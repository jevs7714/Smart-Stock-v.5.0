import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { networkInterfaces } from 'os';

async function bootstrap() {
  // Create the app with detailed logging and increased timeout
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log', 'debug', 'verbose'],
    cors: true, // Enable CORS at app creation
    bodyParser: true,
  });

  // Configure global request timeout and logging
  app.use((req, res, next) => {
    const startTime = Date.now();
    
    // Log request
    console.log(`📥 ${req.method} ${req.url}`);
    console.log('Headers:', req.headers);
    
    // Set timeout
    res.setTimeout(30000, () => {
      console.log(`⚠️ Request timeout for: ${req.method} ${req.url}`);
    });

    // Log response
    res.on('finish', () => {
      const duration = Date.now() - startTime;
      console.log(`📤 ${res.statusCode} ${req.method} ${req.url} - ${duration}ms`);
    });

    next();
  });
  
  // Enable CORS for physical device development
  app.enableCors({
    // Accept requests from Expo app on physical device
    origin: [
      'exp://192.168.0.102:19000',      // Expo Go on physical device
      'http://192.168.0.102:19000',     // Expo app on physical device
      'http://192.168.0.102:19006',     // Expo web on physical device
      'http://192.168.0.102:3000',      // Direct API access
      'http://localhost:19000',         // Local development
      'http://localhost:3000',          // Local API access
    ],
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    allowedHeaders: [
      'Content-Type', 
      'Accept', 
      'Authorization',
      'Origin',
      'X-Requested-With',
    ],
    exposedHeaders: ['Content-Length', 'Content-Type'],
    credentials: true,
    preflightContinue: false,
    optionsSuccessStatus: 204,
  });
  
  console.log('🔒 CORS configured for physical device development');

  // Global validation pipe
  app.useGlobalPipes(new ValidationPipe({ 
    whitelist: true, 
    forbidNonWhitelisted: true, 
    transform: true,
    enableDebugMessages: true, // Enable detailed validation errors
  }));

  const port = process.env.PORT || 3000;
  const host = '0.0.0.0'; // Listen on all network interfaces

  // Get network interfaces for logging
  const nets = networkInterfaces();
  const results = Object.create(null);

  // Get all network interfaces
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      // Skip over non-IPv4 and internal (i.e. 127.0.0.1) addresses
      if (net.family === 'IPv4' && !net.internal) {
        if (!results[name]) {
          results[name] = [];
        }
        results[name].push(net.address);
      }
    }
  }

  await app.listen(port, host);

  // Log all available endpoints
  console.log('\n🚀 Server is running on:');
  console.log(`- Local:            http://localhost:${port}`);
  console.log(`- On Your Network:  http://${Object.values(results).flat()[0]}:${port}`);
  console.log(`- For Emulators:    http://10.0.2.2:${port}`);
  console.log('\nAvailable Network Interfaces:', JSON.stringify(results, null, 2));
  console.log('\nCORS Origins enabled for:');
  console.log('- Expo development client (localhost:19000)');
  console.log('- Expo web (localhost:19006)');
  console.log('- Android emulator (10.0.2.2:19000)');
  console.log('- Local network (192.168.0.102:19000)');
  console.log('\nPress CTRL+C to stop the server');

  console.log('\nServer is running on:');
  console.log(`- Local:            http://localhost:${port}`);
  console.log(`- On Your Network:  http://${Object.values(results).flat()[0]}:${port}`);
  console.log(`- For Emulators:    http://10.0.2.2:${port}`);
  console.log('\nAvailable Network Interfaces:', JSON.stringify(results, null, 2));
}
bootstrap();
