// Сборка установщика FotoS через electron-builder, запущенный как Node (ELECTRON_RUN_AS_NODE=1).
process.argv = [process.argv[0], 'electron-builder', '--win', 'nsis'];
require('../node_modules/electron-builder/cli.js');
