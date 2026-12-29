
const fs = require("fs");
const path = require("path");

const src = path.join(__dirname, "src");
const out = path.join(__dirname, "www");

fs.rmSync(out, {
  recursive: true,
  force: true
});

fs.mkdirSync(out, {
  recursive: true
});

for (const file of fs.readdirSync(src)) {
  fs.copyFileSync(
    path.join(src, file),
    path.join(out, file)
  );
}

console.log("Camera Pro berhasil dibangun!");
