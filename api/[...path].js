'use strict';
// Vercel serverless entry: all /api/* routes go through the same handler.
module.exports = require('../server.js').handler;
