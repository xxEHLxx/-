'use strict';

// PM2 : un seul processus (les sessions WhatsApp ne doivent jamais être ouvertes deux fois).
const settings = require('./settings');

module.exports = {
    apps: [{
        name: (settings.server && settings.server.pm2Name) || 'kewa',
        script: 'index.js',
        cwd: __dirname,
        exec_mode: 'fork',
        instances: 1,
        autorestart: true,
        max_memory_restart: '1200M',
        kill_timeout: 10000,
        shutdown_with_message: false,
        restart_delay: 4000,
        exp_backoff_restart_delay: 2000,
        max_restarts: 30,
        stop_exit_codes: [78],          // conflit de port (autre instance KEWA ou autre application) : pas de relance en boucle
        min_uptime: '20s',
        node_args: '--max-old-space-size=1024',
        out_file: 'logs/out.log',
        error_file: 'logs/error.log',
        merge_logs: true,
        time: true,
        env: { NODE_ENV: 'production' }
    }]
};
