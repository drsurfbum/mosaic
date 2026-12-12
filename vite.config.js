import { defineConfig } from 'vite';
import { resolve } from 'node:path';

const r = (p) => resolve(import.meta.dirname, p);

export default defineConfig({
  build: {
    outDir: 'dist',
    target: 'es2022',
    rollupOptions: {
      input: {
        home: r('index.html'),
        notFound: r('404.html'),
        join: r('join/index.html'),
        reset: r('reset/index.html'),
        family: r('family/index.html'),
        homefeed: r('homefeed/index.html'),
        ideas: r('ideas/index.html'),
        admin: r('admin/index.html'),
        curator: r('curator/index.html'),
        curatorHelp: r('curator/help/index.html'),
        create: r('create/index.html'),
        guide: r('guide/index.html'),
        room: r('room/index.html'),
        egg: r('egg/index.html'),
      },
    },
  },
});
