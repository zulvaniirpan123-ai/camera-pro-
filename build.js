
const fs = require("fs");
const path = require("path");

const out = path.join(__dirname, "www");

fs.rmSync(out, {
  recursive: true,
  force: true
});

fs.mkdirSync(out, {
  recursive: true
});

for (const file of [
  "index.html",
  "app.js",
  "style.css"
]) {
  fs.copyFileSync(
    path.join(__dirname, file),
    path.join(out, file)
  );
}

console.log("Camera Pro berhasil dibangun!");
