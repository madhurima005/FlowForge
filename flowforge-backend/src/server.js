import 'dotenv/config';
import mongoose from 'mongoose';
import app from './app.js';
import redis from './config/redis.js';
import {User,WorkflowVersion,TaskExecution} from './models/index.js';
try{await mongoose.connect(process.env.MONGO_URI||'mongodb://127.0.0.1:27017/flowforge');await redis.ping();await Promise.all([User.init(),WorkflowVersion.init(),TaskExecution.init()]);app.listen(process.env.PORT||5000,()=>console.log('FlowForge API ready'));}catch(e){console.error(e);process.exit(1);}
