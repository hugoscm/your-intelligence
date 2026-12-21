const output = {
  entryFileNames: '[name].js',
  chunkFileNames: '[name].js',
  assetFileNames: '[name][extname]',
};

export default {
  base: './',
  publicDir: false,
  worker: { format: 'es', rolldownOptions: { output } },
  build: {
    outDir: 'runtime/qvac',
    license: { fileName: 'dependencies.md' },
    rolldownOptions: {
      input: 'scripts/sdk.js',
      preserveEntrySignatures: 'strict',
      output,
    },
  },
};
