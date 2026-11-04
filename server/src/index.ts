import { createApp } from './app';
import { config } from './config';

const app = createApp();
app.listen(config.port, () => {
  // eslint-disable-next-line no-console
  console.log(`[boldfit] API listening on http://localhost:${config.port}`);
  console.log(`[boldfit] bearer token: ${config.apiBearerToken}`);
});
