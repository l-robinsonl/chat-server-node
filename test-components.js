#!/usr/bin/env node

import config from './src/config/index.js';
import database from './src/database/index.js';
import workerPool from './src/workers/worker-pool.js';

console.log('🧪 Testing Chat Widget Backend Components');
console.log('=========================================');

async function testConfig() {
  console.log('\n📋 Testing Configuration...');
  try {
    config.validate();
    console.log('✅ Configuration loaded successfully');
    console.log(`   Environment: ${config.app.environment}`);
    console.log(`   Server: ${config.server.host}:${config.server.port}`);
    console.log(`   Workers: ${config.workers.enabled ? 'enabled' : 'disabled'}`);
  } catch (error) {
    console.log('❌ Configuration failed:', error.message);
    return false;
  }
  return true;
}

async function testDatabase() {
  console.log('\n🗄️  Testing Database Connection...');
  try {
    await database.connect();
    const health = await database.healthCheck();
    if (health.status === 'healthy') {
      console.log('✅ Database connected successfully');
      console.log(`   Timestamp: ${health.timestamp}`);
    } else {
      console.log('❌ Database unhealthy:', health.error);
      return false;
    }
    await database.disconnect();
  } catch (error) {
    console.log('❌ Database connection failed:', error.message);
    return false;
  }
  return true;
}

async function testWorkers() {
  console.log('\n⚙️  Testing Worker Pool...');
  try {
    await workerPool.initialize();
    const stats = workerPool.getStats();
    console.log('✅ Worker pool initialized');
    console.log(`   Total workers: ${stats.totalWorkers}`);
    console.log(`   Available workers: ${stats.availableWorkers}`);
    
    // Test a simple task
    const result = await workerPool.executeTask('process_message', {
      message: 'Hello, test!',
      conversationId: 'test_conv',
      phoneNumber: '+1234567890'
    });
    
    if (result.id) {
      console.log('✅ Worker task executed successfully');
    } else {
      console.log('❌ Worker task failed');
      return false;
    }
    
    await workerPool.terminate();
  } catch (error) {
    console.log('❌ Worker pool failed:', error.message);
    return false;
  }
  return true;
}

async function runTests() {
  const configOk = await testConfig();
  const dbOk = await testDatabase();
  const workersOk = await testWorkers();
  
  console.log('\n📊 Test Results');
  console.log('===============');
  console.log(`Configuration: ${configOk ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`Database:      ${dbOk ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`Workers:       ${workersOk ? '✅ PASS' : '❌ FAIL'}`);
  
  const allPassed = configOk && dbOk && workersOk;
  
  if (allPassed) {
    console.log('\n🎉 All tests passed! The API is ready to start.');
    console.log('   Run `npm start` or `./start.sh` to start the server.');
  } else {
    console.log('\n⚠️  Some tests failed. Please check the configuration and dependencies.');
  }
  
  process.exit(allPassed ? 0 : 1);
}

runTests().catch(error => {
  console.error('💥 Test runner failed:', error);
  process.exit(1);
});
