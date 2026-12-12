export const notFound = (req, res, next) => {
  res.status(404).json({
    ok: false,
    message: `Route not found: ${req.originalUrl}`,
  });
};

export const errorHandler = (err, req, res, next) => {
  const statusCode = err.statusCode || 500;

  res.status(statusCode).json({
    ok: false,
    message: err.message || 'Internal Server Error',
  });
};
