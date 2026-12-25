// Loaded into the server under test. Windows has no signal that lets a program save before it ends, so the test
// asks over the process channel, and the server does what it does when a host stops it.
process.on('message', (message) => { if (message === 'stop') process.emit('SIGTERM'); });
