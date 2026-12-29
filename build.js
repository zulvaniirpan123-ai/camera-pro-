const fs = require("fs");
const path = require("path");
const esbuild = require("esbuild");

const out = path.join(__dirname, "www");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

for (const file of ["index.html", "style.css"]) {
  fs.copyFileSync(path.join(__dirname, file), path.join(out, file));
}

esbuild.buildSync({
  entryPoints: [path.join(__dirname, "app.js")],
  outfile: path.join(out, "app.js"),
  bundle: true,
  platform: "browser",
  format: "iife",
  target: ["es2020"]
});

console.log("Camera Pro berhasil dibangun dengan dukungan simpan ke Galeri HP.");
