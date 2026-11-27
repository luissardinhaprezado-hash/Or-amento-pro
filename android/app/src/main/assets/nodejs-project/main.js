process.env.ORCAMENTO_DATA_DIR = process.argv[2];
process.chdir(__dirname);
require('./server/server.js');
