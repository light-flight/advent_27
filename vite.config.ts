import { defineConfig } from 'vite';

// Время сборки по Москве — показывается значком версии, чтобы понимать, что задеплоено и открыто.
// (.git в Docker-сборку не попадает, поэтому хэш коммита не берём.)
const built = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})
  .format(new Date())
  .replace(',', '');

export default defineConfig({
  server: { host: true },
  build: { target: 'es2022', assetsInlineLimit: 0 },
  define: { __BUILD__: JSON.stringify(built) },
});
