function truncateText(value, maxLength) {
  const text = value == null ? '' : String(value);
  if (text.length <= maxLength) {
    return text;
  }

  return text.slice(0, maxLength);
}

function isBlank(value) {
  return value == null || String(value).trim() === '';
}

module.exports = {
  isBlank,
  truncateText
};
