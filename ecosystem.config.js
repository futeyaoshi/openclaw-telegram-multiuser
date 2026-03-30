module.exports = {
  apps: [
    {
      name: 'openclaw-telegram-bot',
      script: 'server/index.js',
      instances: 1,
      autorestart: true,
      max_restarts: 20,
      restart_delay: 5000,
      max_memory_restart: '300M',
      watch: false,
      env_file: '.env',
      error_file: 'data/pm2-error.log',
      out_file: 'data/pm2-out.log',
      merge_logs: true,
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    },
  ],
};
