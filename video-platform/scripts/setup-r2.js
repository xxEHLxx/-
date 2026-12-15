#!/usr/bin/env node
/**
 * scripts/setup-r2.js — prépare les deux buckets R2 (idempotent).
 *
 *   node --env-file=.env scripts/setup-r2.js
 *
 * - crée les buckets privé et public s'ils n'existent pas (le jeton API doit avoir
 *   le droit « Admin Read & Write » pour cette étape ; sinon créez-les dans le tableau de bord) ;
 * - applique la configuration CORS nécessaire à l'envoi direct depuis le navigateur
 *   (bucket privé : PUT des parties multipart, ETag exposé) et à la lecture HLS
 *   (bucket public : GET/HEAD) ;
 * - ajoute une règle de cycle de vie qui abandonne les envois multipart incomplets
 *   (filet de sécurité en plus du nettoyage applicatif).
 */
import {
  CreateBucketCommand, HeadBucketCommand, PutBucketCorsCommand, GetBucketCorsCommand,
  PutBucketLifecycleConfigurationCommand,
} from '@aws-sdk/client-s3';
import settings from '../settings.js';
import { r2 } from '../lib/r2.js';

const origins = settings.security.allowedOrigins;
const abortDays = Math.ceil(settings.upload.sessionTtlHours / 24) + 1;

async function ensureBucket(name) {
  try {
    await r2.send(new HeadBucketCommand({ Bucket: name }));
    console.log(`✓ bucket ${name} présent`);
  } catch (err) {
    if (err?.$metadata?.httpStatusCode !== 404 && err?.name !== 'NotFound' && err?.name !== 'NoSuchBucket') throw err;
    await r2.send(new CreateBucketCommand({ Bucket: name }));
    console.log(`+ bucket ${name} créé`);
  }
}

async function main() {
  const { privateBucket, publicBucket } = settings.r2;
  await ensureBucket(privateBucket);
  await ensureBucket(publicBucket);

  await r2.send(new PutBucketCorsCommand({
    Bucket: privateBucket,
    CORSConfiguration: {
      CORSRules: [{
        AllowedOrigins: origins,
        AllowedMethods: ['PUT', 'GET', 'HEAD'],
        AllowedHeaders: ['content-type', 'content-length', 'range'],
        ExposeHeaders: ['ETag', 'Content-Length', 'Content-Range'],
        MaxAgeSeconds: 3600,
      }],
    },
  }));
  console.log(`✓ CORS ${privateBucket} : PUT/GET/HEAD depuis ${origins.join(', ')}`);

  await r2.send(new PutBucketCorsCommand({
    Bucket: publicBucket,
    CORSConfiguration: {
      CORSRules: [{
        AllowedOrigins: origins,
        AllowedMethods: ['GET', 'HEAD'],
        AllowedHeaders: ['range'],
        ExposeHeaders: ['Content-Length', 'Content-Range', 'ETag'],
        MaxAgeSeconds: 86400,
      }],
    },
  }));
  console.log(`✓ CORS ${publicBucket} : GET/HEAD depuis ${origins.join(', ')}`);

  try {
    await r2.send(new PutBucketLifecycleConfigurationCommand({
      Bucket: privateBucket,
      LifecycleConfiguration: {
        Rules: [{
          ID: 'abort-incomplete-multipart',
          Status: 'Enabled',
          Filter: { Prefix: 'uploads/' },
          AbortIncompleteMultipartUpload: { DaysAfterInitiation: abortDays },
        }],
      },
    }));
    console.log(`✓ cycle de vie ${privateBucket} : abandon des envois incomplets après ${abortDays} jours`);
  } catch (err) {
    console.warn(`! règle de cycle de vie non appliquée (${err.name}) : le nettoyage applicatif reste actif.`);
  }

  const cors = await r2.send(new GetBucketCorsCommand({ Bucket: privateBucket }));
  if (!cors.CORSRules?.[0]?.ExposeHeaders?.map((h) => h.toLowerCase()).includes('etag')) {
    throw new Error('Vérification CORS échouée : ETag non exposé sur le bucket privé.');
  }
  console.log('Configuration R2 terminée.');
}

main().catch((err) => {
  console.error(`Échec : ${err.name || ''} ${err.message}`);
  process.exit(1);
});
