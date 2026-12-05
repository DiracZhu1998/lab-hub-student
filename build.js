const fs = require('fs'), path = require('path');
const dir = __dirname;
const html = fs.readFileSync(path.join(dir, 'student.html'), 'utf8');
const src = fs.readFileSync(path.join(dir, 'worker.src.js'), 'utf8');
const out = src.replace('__STUDENT_HTML__', function () { return JSON.stringify(html); });
fs.writeFileSync(path.join(dir, 'worker.js'), out);
fs.writeFileSync(path.join(dir, 'worker.mjs'), out);
console.log('built worker.js', out.length, 'bytes');
