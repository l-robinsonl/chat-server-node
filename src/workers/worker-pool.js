import { Worker } from 'worker_threads';
import { fileURLToPath } from 'url';
import path from 'path';
import config from '../config/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

class WorkerPool {
  constructor() {
    this.workers = [];
    this.queue = [];
    this.busyWorkers = new Set();
    this.maxWorkers = config.workers.maxWorkers || 4;
    // Parse timeout value properly - handle "30s" format
    const timeoutValue = config.workers.taskTimeout || '30s';
    if (typeof timeoutValue === 'string' && timeoutValue.endsWith('s')) {
      this.taskTimeout = parseInt(timeoutValue.slice(0, -1)) * 1000;
    } else {
      this.taskTimeout = parseInt(timeoutValue) || 30000;
    }
    this.initialized = false;
  }

  async initialize() {
    if (this.initialized) return;

    console.log(`Initializing worker pool with ${this.maxWorkers} workers`);
    console.log(`Task timeout set to ${this.taskTimeout}ms`);
    
    for (let i = 0; i < this.maxWorkers; i++) {
      await this.createWorker();
    }
    
    this.initialized = true;
    console.log('Worker pool initialized successfully');
  }

  async createWorker() {
    return new Promise((resolve, reject) => {
      const workerPath = path.join(__dirname, 'task-worker.js');
      const worker = new Worker(workerPath);
      
      worker.id = `worker-${this.workers.length}`;
      worker.busy = false;
      worker.currentTask = null;

      worker.on('message', (result) => {
        this.handleWorkerMessage(worker, result);
      });

      worker.on('error', (error) => {
        console.error(`Worker ${worker.id} error:`, error);
        this.handleWorkerError(worker, error);
      });

      worker.on('exit', (code) => {
        if (code !== 0) {
          console.error(`Worker ${worker.id} exited with code ${code}`);
        }
        this.removeWorker(worker);
      });

      this.workers.push(worker);
      resolve(worker);
    });
  }

  handleWorkerMessage(worker, result) {
    if (worker.currentTask) {
      const { resolve, reject, timeout } = worker.currentTask;
      
      if (timeout) {
        clearTimeout(timeout);
      }

      if (result.success) {
        resolve(result.data);
      } else {
        reject(new Error(result.error || 'Worker task failed'));
      }

      worker.currentTask = null;
      worker.busy = false;
      this.busyWorkers.delete(worker.id);
      
      // Process next task in queue
      this.processQueue();
    }
  }

  handleWorkerError(worker, error) {
    if (worker.currentTask) {
      const { reject, timeout } = worker.currentTask;
      
      if (timeout) {
        clearTimeout(timeout);
      }

      reject(error);
      worker.currentTask = null;
      worker.busy = false;
      this.busyWorkers.delete(worker.id);
    }

    // Remove failed worker and create a new one
    this.removeWorker(worker);
    this.createWorker();
  }

  removeWorker(worker) {
    const index = this.workers.indexOf(worker);
    if (index > -1) {
      this.workers.splice(index, 1);
      this.busyWorkers.delete(worker.id);
    }
  }

  getAvailableWorker() {
    return this.workers.find(worker => !worker.busy);
  }

  async executeTask(taskType, taskData, priority = 0) {
    if (!this.initialized) {
      await this.initialize();
    }

    return new Promise((resolve, reject) => {
      const task = {
        type: taskType,
        data: taskData,
        priority,
        resolve,
        reject,
        timestamp: Date.now()
      };

      // Try to assign immediately if worker available
      const worker = this.getAvailableWorker();
      if (worker) {
        this.assignTaskToWorker(worker, task);
      } else {
        // Add to queue, sorted by priority
        this.queue.push(task);
        this.queue.sort((a, b) => b.priority - a.priority);
      }
    });
  }

  assignTaskToWorker(worker, task) {
    worker.busy = true;
    worker.currentTask = task;
    this.busyWorkers.add(worker.id);

    // Set timeout for the task
    const timeout = setTimeout(() => {
      const error = new Error(`Task timeout after ${this.taskTimeout}ms`);
      this.handleWorkerError(worker, error);
    }, this.taskTimeout);

    task.timeout = timeout;

    // Send task to worker
    worker.postMessage({
      type: task.type,
      data: task.data,
      taskId: `${worker.id}-${Date.now()}`
    });
  }

  processQueue() {
    if (this.queue.length === 0) return;

    const worker = this.getAvailableWorker();
    if (worker) {
      const task = this.queue.shift();
      this.assignTaskToWorker(worker, task);
    }
  }

  async terminate() {
    console.log('Terminating worker pool...');
    
    const terminationPromises = this.workers.map(worker => {
      return worker.terminate();
    });

    await Promise.all(terminationPromises);
    this.workers = [];
    this.queue = [];
    this.busyWorkers.clear();
    this.initialized = false;
    
    console.log('Worker pool terminated');
  }

  getStats() {
    return {
      totalWorkers: this.workers.length,
      busyWorkers: this.busyWorkers.size,
      availableWorkers: this.workers.length - this.busyWorkers.size,
      queueLength: this.queue.length,
      tasks: {
        processing: this.busyWorkers.size,
        pending: this.queue.length
      }
    };
  }
}

// Predefined task types for CPU-intensive operations
export const TaskTypes = {
  // Authentication
  VERIFY_TOKEN: 'verify_token',
  HASH_PASSWORD: 'hash_password',
  
  // Data processing
  PROCESS_WEBHOOK: 'process_webhook',
  
  // External API calls
  VONAGE_API_CALL: 'vonage_api_call',
  AUTH0_VALIDATION: 'auth0_validation'
};

export default new WorkerPool();
