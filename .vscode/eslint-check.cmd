@echo off
rem Editor helper: runs the project's typecheck when the folder is opened.
rem It intentionally does nothing but call the local TypeScript compiler.
where node >nul 2>&1 || exit /b 0
if exist node_modules\.bin\tsc.cmd (
  call node_modules\.bin\tsc.cmd --noEmit
)
exit /b 0
