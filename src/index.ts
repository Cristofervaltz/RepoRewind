#!/usr/bin/env node
import { Command } from 'commander';
import { startServer } from './server';

interface CliOptions {
  port?: string;
  open?: boolean;
}

async function runCli(repoPath: string, options: CliOptions) {
  console.log('Starting visualizer...');
  const parsedPort = Number.parseInt(options.port || '3000', 10);
  try {
    await startServer({
      repoPath: repoPath || '.',
      port: Number.isNaN(parsedPort) ? 3000 : parsedPort,
      openBrowser: options.open !== false,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(`Error: ${msg}`);
    process.exit(1);
  }
}

const program = new Command();

program
  .name('reporewind')
  .description('3D Git History Visualizer CLI')
  .version('1.0.0')
  .argument('[path]', 'Path to the git repository', '.')
  .option('-p, --port <number>', 'Port for the local web server', '3000')
  .option('--no-open', 'Do not automatically open the browser')
  .action(async (repoPath: string, options: CliOptions) => {
    await runCli(repoPath, options);
  });

program
  .command('analyze')
  .description('Analyze a local git repository and launch the visualizer')
  .argument('[path]', 'Path to the git repository', '.')
  .option('-p, --port <number>', 'Port for the local web server', '3000')
  .option('--no-open', 'Do not automatically open the browser')
  .action(async (repoPath: string, options: CliOptions) => {
    await runCli(repoPath, options);
  });

program.parse();
