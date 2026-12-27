/** Phaser 4(MIT)에서 쓰는 부품만 불러온다. 'phaser-src'는 vite.config.ts가 node_modules/phaser/src로 이어 준다 */
declare module 'phaser-src/core/Game.js' { const Game: typeof import('phaser').Game; export default Game; }
declare module 'phaser-src/scene/Scene.js' { const Scene: typeof import('phaser').Scene; export default Scene; }
declare module 'phaser-src/*';
