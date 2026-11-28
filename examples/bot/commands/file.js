const { command, option } = require('@nescord/core');

// Attachment option. Slash: pick a file. Text: attach it to "!file".
module.exports = command({
  name: 'file',
  description: 'Describe an attached file',
  options: { file: option.attachment('Any file', { required: true }) },
  run(ctx) {
    const { filename, size, contentType } = ctx.options.file;

    return ctx.reply(
      `${filename}: ${size} bytes (${contentType ?? 'unknown'})`,
    );
  },
});
