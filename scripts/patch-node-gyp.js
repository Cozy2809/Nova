'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { rebuild } = require('@electron/rebuild');

const projectRoot = path.resolve(__dirname, '..');
const packageJson = JSON.parse(
  fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8'),
);
const lock = JSON.parse(
  fs.readFileSync(path.join(projectRoot, 'package-lock.json'), 'utf8'),
);

function assertNoGitDependencies() {
  const gitDependency = /^(?:git\+|ssh:\/\/|git@|github:)/i;
  for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    for (const [name, spec] of Object.entries(packageJson[section] || {})) {
      if (gitDependency.test(spec)) {
        throw new Error(`${section}.${name} uses a Git dependency; use an npm registry package instead.`);
      }
    }
  }

  for (const [name, entry] of Object.entries(lock.packages || {})) {
    if (entry.resolved && gitDependency.test(entry.resolved)) {
      throw new Error(`The lockfile contains a Git dependency at ${name}; use an npm registry package instead.`);
    }
  }
}

async function main() {
  assertNoGitDependencies();

  if (!packageJson.dependencies || !packageJson.dependencies['better-sqlite3']) {
    throw new Error('better-sqlite3 must be a project dependency.');
  }

  const electronPackage = JSON.parse(
    fs.readFileSync(
      require.resolve('electron/package.json', { paths: [projectRoot] }),
      'utf8',
    ),
  );

  console.log(`Rebuilding better-sqlite3 for Electron ${electronPackage.version}...`);
  await rebuild({
    buildPath: projectRoot,
    electronVersion: electronPackage.version,
    arch: process.arch,
    force: true,
    onlyModules: ['better-sqlite3'],
  });
  console.log('better-sqlite3 is ready for Electron.');
}

main().catch((error) => {
  console.error(`Native dependency rebuild failed: ${error.message}`);
  process.exitCode = 1;
});
