// utils/httpError.js
// Create an Error carrying an HTTP status for the global error middleware.
module.exports = function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
};
