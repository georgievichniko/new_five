import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yazl from 'yazl';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

// По умолчанию внешние URL запрещены.
// Добавлять только осознанно согласованные исключения.
// Пространство имён SVG в встроенных data:-картинках — не сетевой запрос.
const ALLOWED_EXTERNAL_URLS = ['http://www.w3.org/2000/svg'];

const nameIdx = process.argv.indexOf('--name');
const TARGET = nameIdx > 0 ? process.argv[nameIdx + 1] : '';
const REQUIRE_OWNER = process.argv.includes('--require-owner');
const ARCHIVE_PREFIX = TARGET ? `five-in-row-${TARGET}-` : 'five-in-row-';

function fail(message) {
  console.error(`Ошибка упаковки: ${message}`);
  process.exitCode = 1;
}

function listFiles(directory) {
  const result = [];

  for (const entry of fs.readdirSync(directory, {
    withFileTypes: true,
  })) {
    const fullPath = path.join(directory, entry.name);

    if (entry.isSymbolicLink()) {
      throw new Error(`Символические ссылки запрещены: ${fullPath}`);
    }

    if (entry.isDirectory()) {
      result.push(...listFiles(fullPath));
    } else if (entry.isFile()) {
      result.push(fullPath);
    } else {
      throw new Error(`Неизвестный тип файла: ${fullPath}`);
    }
  }

  return result;
}

function validateTextFile(filePath) {
  const extension = path.extname(filePath).toLowerCase();

  if (!['.html', '.js', '.mjs', '.cjs', '.css'].includes(extension)) {
    return;
  }

  const content = fs.readFileSync(filePath, 'utf8');
  const relativePath = path.relative(DIST_DIR, filePath);

  // Запрещены абсолютные ссылки на ресурсы приложения:
  // /assets/..., /assets/... в CSS/JS/HTML.
  const absoluteAssetPath = /(^|["'(\s=])\/assets(?:\/|["')?#\s])/m;

  if (absoluteAssetPath.test(content)) {
    throw new Error(
      `${relativePath}: найден абсолютный путь /assets`,
    );
  }

  if (TARGET === 'vk') {
    // VK 4.1.8 / 4.2.6: в игре не должно быть упоминаний других платформ.
    const other = content.match(/Яндекс|Yandex|YaGames|sdk\.js/i);
    if (other) throw new Error(`${relativePath}: в VK-сборке найдено упоминание другой платформы: ${other[0]}`);
  }
  if (REQUIRE_OWNER && content.includes('ПОДСТАВИТЬ')) {
    throw new Error(`${relativePath}: не заполнены реквизиты владельца (src/legal/owner.ts)`);
  }

  const externalUrls = content.match(/https?:\/\/[^\s"'<>`)}\]]+/gi) ?? [];

  for (const url of externalUrls) {
    const normalized = url.replace(/%27.*$/, '').replace(/[.,;]+$/, '');

    const allowed = ALLOWED_EXTERNAL_URLS.some(
      (entry) => normalized === entry,
    );

    if (!allowed) {
      throw new Error(
        `${relativePath}: внешняя ссылка запрещена: ${normalized}`,
      );
    }
  }
}

async function main() {
  const packagePath = path.join(ROOT_DIR, 'package.json');

  if (!fs.existsSync(packagePath)) {
    throw new Error('Не найден package.json');
  }

  if (!fs.existsSync(DIST_DIR)) {
    throw new Error('Не найдена папка dist/. Сначала запустите npm run build.');
  }

  const packageJson = JSON.parse(
    fs.readFileSync(packagePath, 'utf8'),
  );

  if (
    typeof packageJson.version !== 'string' ||
    !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(packageJson.version)
  ) {
    throw new Error('Некорректная версия в package.json');
  }

  const indexPath = path.join(DIST_DIR, 'index.html');

  if (!fs.existsSync(indexPath) || !fs.statSync(indexPath).isFile()) {
    throw new Error('index.html должен находиться в корне dist/');
  }

  const files = listFiles(DIST_DIR);

  if (files.length === 0) {
    throw new Error('Папка dist/ пуста');
  }

  for (const file of files) {
    validateTextFile(file);
  }

  // В архив попадают только файлы из dist/.
  // index.html окажется в корне ZIP, а не внутри папки dist/.
  const archivePath = path.join(
    ROOT_DIR,
    `${ARCHIVE_PREFIX}${packageJson.version}.zip`,
  );

  const zip = new yazl.ZipFile();

  const output = fs.createWriteStream(archivePath);

  const finished = new Promise((resolve, reject) => {
    output.on('close', resolve);
    output.on('error', reject);
    zip.outputStream.on('error', reject);
  });

  for (const file of files) {
    const archiveName = path
      .relative(DIST_DIR, file)
      .split(path.sep)
      .join('/');

    if (
      archiveName.startsWith('/') ||
      archiveName.split('/').includes('..')
    ) {
      throw new Error(`Недопустимый путь в архиве: ${archiveName}`);
    }

    zip.addFile(file, archiveName);
  }

  zip.end();
  zip.outputStream.pipe(output);

  await finished;

  const stats = fs.statSync(archivePath);

  console.log(`Архив: ${path.basename(archivePath)}`);
  console.log(`Файлов: ${files.length}`);
  console.log(`Размер: ${(stats.size / 1024).toFixed(2)} КБ`);
  console.log('Проверки пройдены.');
}

main().catch((error) => {
  fail(error instanceof Error ? error.message : String(error));
});
