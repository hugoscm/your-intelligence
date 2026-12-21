import { copyFileSync, cpSync, mkdirSync, renameSync } from 'node:fs';

const output = 'licenses/qvac';
const addon = 'node_modules/@qvac/llm-llamacpp';
mkdirSync(output, { recursive: true });
renameSync('runtime/qvac/dependencies.md', output + '/dependencies.md');
for (const name of ['sdk', 'inference', 'logging', 'llm-llamacpp']) {
  copyFileSync('node_modules/@qvac/' + name + '/NOTICE', output + '/' + name + '-NOTICE');
}
copyFileSync(addon + '/LICENSE', output + '/LICENSE');
cpSync(addon + '/prebuilds/web/licenses', output + '/web', { recursive: true });
copyFileSync(addon + '/prebuilds/web/build-manifest.json', output + '/build-manifest.json');
