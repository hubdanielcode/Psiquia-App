// "server-only" throws outside React Server Components, so tests load an empty stub.
const path = require.resolve("server-only");
require.cache[path] = { id: path, filename: path, loaded: true, exports: {} };

// Signal test runtime and strip real AI credentials from the shell environment.
process.env.PSIQUIA_TEST_ENV = "1";
delete process.env.GEMINI_API_KEY;
delete process.env.GOOGLE_API_KEY;
delete process.env.ANTHROPIC_API_KEY;

// Fake URL so modules that import Prisma can load. Tests never connect to it.
process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/test";
