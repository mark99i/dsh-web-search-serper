// Test-only module-resolution shim. The plugin imports @deepseek-ai/* packages that the DSH
// plugin loader resolves against the DSH installation; plain `node --test` started from this
// project directory cannot see them, so this hook maps every @deepseek-ai/* specifier to the
// matching package inside that installation. The harness itself never loads this file.
import { registerHooks } from "node:module";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** Where the DSH installation keeps the @deepseek-ai packages this plugin imports. */
const DSH_MODULES = process.env.DSH_MODULES ?? "/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules";

/**
 * Read a package's entry file from its manifest. The `import` condition wins over `default`
 * (schemastery ships both a CJS `main` and an ESM entry), and `main` covers manifest-less
 * shapes; the values seen across the installation are plain strings.
 * @param pkgDir - the package directory inside the DSH installation.
 * @returns the entry path relative to the package directory.
 */
function packageEntry(pkgDir) {
	const manifest = JSON.parse(readFileSync(path.join(pkgDir, "package.json"), "utf8"));
	const dot = manifest.exports?.["."];
	const conditional = typeof dot === "string" ? dot : typeof dot === "object" && dot !== null ? typeof dot.import === "string" ? dot.import : typeof dot.default === "string" ? dot.default : void 0 : void 0;
	return conditional ?? (typeof manifest.main === "string" ? manifest.main : "index.js");
}

/**
 * Resolve one `@deepseek-ai/pkg/subpath` reference to a file inside the package directory.
 * @param pkgDir - the package directory inside the DSH installation.
 * @param subpath - the requested path below the package root.
 * @returns the existing file, or undefined when no candidate exists.
 */
function packageFile(pkgDir, subpath) {
	for (const candidate of [subpath, `${subpath}.js`, `${subpath}.mjs`, `${subpath}/index.js`]) {
		const file = path.join(pkgDir, candidate);
		if (existsSync(file) && statSync(file).isFile()) return file;
	}
	return void 0;
}

registerHooks({
	resolve(specifier, context, nextResolve) {
		if (!specifier.startsWith("@deepseek-ai/")) return nextResolve(specifier, context);
		const [, pkg, ...rest] = specifier.split("/");
		if (pkg === void 0 || pkg.length === 0) return nextResolve(specifier, context);
		const pkgDir = path.join(DSH_MODULES, "@deepseek-ai", pkg);
		// A package the installation does not carry falls through to normal resolution, so the
		// shim never masks a genuinely missing dependency with a confusing remap error.
		if (!existsSync(pkgDir)) return nextResolve(specifier, context);
		const file = rest.length === 0 ? path.join(pkgDir, packageEntry(pkgDir)) : packageFile(pkgDir, rest.join("/"));
		if (file === void 0) return nextResolve(specifier, context);
		return nextResolve(pathToFileURL(file).href, context);
	}
});
