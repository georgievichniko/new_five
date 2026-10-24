import { startApp } from './app';
import { createPlatform } from './platform';

const platform = createPlatform();
const INIT_LIMIT_MS = 6000;

// Если SDK платформы не ответил (или завис), играем без него: игра не должна висеть на загрузке.
const limit = new Promise<void>((resolve) => { window.setTimeout(resolve, INIT_LIMIT_MS); });

Promise.race([platform.init().catch(() => undefined), limit]).then(() => {
  startApp(platform);
  platform.lifecycle.ready();
});
