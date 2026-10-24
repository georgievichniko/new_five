import { startApp } from './app';
import { createPlatform } from './platform';

const platform = createPlatform();

// Если SDK платформы не ответил, играем без него: игра не должна зависать на загрузке.
platform
  .init()
  .catch(() => undefined)
  .then(() => {
    startApp(platform);
    platform.lifecycle.ready();
  });
