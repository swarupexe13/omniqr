import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Node environment: the CLI never touches a DOM.
    environment: 'node',
  },
});
