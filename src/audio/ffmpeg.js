const { spawn } = require('child_process');
const path = require('path');

async function normalizeAudio(inputPath, outputPath, options = {}) {
  const sampleRate = options.sampleRate || 16000;
  const bitrate = options.bitrate || '32k';

  await runFfmpeg([
    '-y',
    '-i', inputPath,
    '-ac', '1',
    '-ar', String(sampleRate),
    '-b:a', bitrate,
    outputPath
  ]);

  return outputPath;
}

async function chunkAudio(inputPath, outputDir, options = {}) {
  const chunkSeconds = options.chunkSeconds || 600;
  const sampleRate = options.sampleRate || 16000;
  const bitrate = options.bitrate || '32k';
  const pattern = path.join(outputDir, 'chunk-%03d.mp3');

  await runFfmpeg([
    '-y',
    '-i', inputPath,
    '-ac', '1',
    '-ar', String(sampleRate),
    '-b:a', bitrate,
    '-f', 'segment',
    '-segment_time', String(chunkSeconds),
    '-reset_timestamps', '1',
    pattern
  ]);

  const fs = require('fs/promises');
  const files = await fs.readdir(outputDir);
  return files
    .filter((file) => /^chunk-\d+\.mp3$/i.test(file))
    .sort()
    .map((file, index) => ({
      chunkIndex: index + 1,
      path: path.join(outputDir, file)
    }));
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', args, {
      windowsHide: true
    });
    let stderr = '';

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`ffmpeg failed with exit code ${code}: ${stderr.slice(-1000)}`));
    });
  });
}

module.exports = {
  chunkAudio,
  normalizeAudio,
  runFfmpeg
};
