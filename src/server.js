import { createApp } from './app.js';

const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;
const app = createApp();

app.listen(PORT, () => {
  console.log(`nodejs-ticket-api listening on http://localhost:${PORT}`);
});
