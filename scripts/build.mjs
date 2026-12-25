import esbuild from 'esbuild';
import { readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const watch = process.argv.includes('--watch');
// The bundled libraries ask for their license text in every copy.
const licenses = ['docx', 'fflate', 'nanoid']
	.map((name) => name + '\n\n' + readFileSync(root + 'node_modules/' + name + '/LICENSE', 'utf8').trim())
	.join('\n\n---\n\n')
	.replaceAll('*/', '* /');
const options = {
	absWorkingDir: root,
	banner: { js: '/*\nBuilt from TypeScript with esbuild. The source is at https://github.com/ahulax/paper-sets\n*/' },
	footer: { js: '/*\nThis file contains these libraries:\n\n' + licenses + '\n*/' },
	entryPoints: ['src/main.ts'],
	bundle: true,
	external: ['obsidian', 'electron', ...builtinModules],
	format: 'cjs',
	target: 'es2022',
	logLevel: 'info',
	sourcemap: watch ? 'inline' : false,
	minify: !watch,
	legalComments: 'eof',
	outfile: 'main.js',
};

if (watch) await (await esbuild.context(options)).watch();
else await esbuild.build(options);
