export function notFoundHandler(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}

export function errorHandler(err, req, res, _next) {
  const status = err.statusCode || err.status || 500;
  // Never leak password hashes, tokens, or stack traces in production
  const message = status >= 500 ? 'Internal server error' : err.message;
  if (status >= 500) {
    console.error('[API Error]', req.method, req.originalUrl, err.message);
  }
  res.status(status).json({ error: message });
}
