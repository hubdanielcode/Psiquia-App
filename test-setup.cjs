// "server-only" throws outside React Server Components, so tests load an empty stub.
const path = require.resolve("server-only");
require.cache[path] = { id: path, filename: path, loaded: true, exports: {} };

// Fake URL so modules that import Prisma can load. Tests never connect to it.
process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/test";
