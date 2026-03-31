const path = require('path');
const dotenv = require('dotenv');

const envConfig = dotenv.config({
  path: path.join(__dirname, '.env'),
}).parsed || {};

module.exports = {
  apps: [
    {
      name: 'openclaw-telegram-bot',
      script: 'server/index.js',
      cwd: __dirname,
      instances: 1,
      autorestart: true,
      max_restarts: 20,
      restart_delay: 5000,
      max_memory_restart: '300M',
      watch: false,
      env: {
        ...envConfig,
        HOME: '/root',
        PATH: '/root/.local/bin:/root/.local/share/pnpm:/root/.nvm/versions/node/v22.22.2/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
      },
      error_file: 'data/pm2-error.log',
      out_file: 'data/pm2-out.log',
      merge_logs: true,
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    },
  ],
};
