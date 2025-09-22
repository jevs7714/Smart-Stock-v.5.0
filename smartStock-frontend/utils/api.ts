import { Platform } from 'react-native';

// API Configuration
const LOCAL_IP = '192.168.0.102'; // Your computer's IP address
const API_PORT = '3000';

// Get the base URL based on environment
const getBaseUrl = () => {
  // For both development and production on physical device, use the local IP
  const baseUrl = `http://${LOCAL_IP}:${API_PORT}`;
  console.log('Using API URL:', baseUrl);
  console.log('Platform:', Platform.OS);
  return baseUrl;
};

// Initialize and export the base URL
export const BASE_URL = getBaseUrl();
console.log('Current Platform:', Platform.OS);
console.log('Using API URL:', BASE_URL);

// Define response types
interface AuthResponse {
  idToken: string;
  displayName: string;
  email: string;
  message?: string;
  statusCode?: number;
}

// Increased timeout and added retry logic
const fetchWithTimeout = async (url: string, options: RequestInit, timeout = 10000, retries = 2) => {
  const controller = new AbortController();
  let attempt = 0;

  while (attempt <= retries) {
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      console.log(`Attempt ${attempt + 1}/${retries + 1} for ${url}`);
      
      // First try the health check endpoint
      if (attempt === 0) {
        try {
          const healthUrl = `${BASE_URL}/health`;
          console.log('Checking server health at:', healthUrl);
          const healthResponse = await fetch(healthUrl, { 
            signal: controller.signal,
            headers: options.headers 
          });
          if (healthResponse.ok) {
            const health = await healthResponse.json();
            console.log('Server health check passed:', health);
          } else {
            console.warn('Server health check failed:', await healthResponse.text());
          }
        } catch (healthError) {
          console.error('Health check failed:', healthError);
        }
      }

      // Make the actual request
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          ...options.headers,
          'Accept': 'application/json',
          'Connection': 'keep-alive',
        }
      });

      clearTimeout(timeoutId);

      // Log response details
      console.log('Response status:', response.status);
      console.log('Response headers:', Object.fromEntries(response.headers.entries()));

      return response;

    } catch (error) {
      clearTimeout(timeoutId);
      
      console.error(`Attempt ${attempt + 1} failed:`, {
        error: error.message,
        type: error.name,
        url,
        attempt
      });

      if (error.name === 'AbortError') {
        if (attempt === retries) {
          throw new Error(`Request timeout after ${retries + 1} attempts. Server is not responding.`);
        }
      } else if (error.name === 'TypeError' && error.message.includes('Network request failed')) {
        if (attempt === retries) {
          throw new Error(`Network error after ${retries + 1} attempts. Please check your connection.`);
        }
      } else {
        throw error; // Throw other errors immediately
      }

      attempt++;
      await new Promise(resolve => setTimeout(resolve, 1000 * attempt)); // Exponential backoff
    }
  }

  throw new Error('Request failed after all retries');
};

export const api = {
  signup: async (body: any) => {
    try {
      console.log('Making signup request to:', `${BASE_URL}/auth/signup`);
      return await fetchWithTimeout(
        `${BASE_URL}/auth/signup`,
        {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            'Accept': 'application/json'
          },
          body: JSON.stringify(body),
        },
        10000 // 10 second timeout
      );
    } catch (error) {
      console.error('API Signup Error:', error);
      throw error;
    }
  },
  
  signin: async (body: any) => {
    try {
      console.log('Making signin request to:', `${BASE_URL}/auth/signin`);
      return await fetchWithTimeout(
        `${BASE_URL}/auth/signin`,
        {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            'Accept': 'application/json'
          },
          body: JSON.stringify(body),
        },
        10000 // 10 second timeout
      );
    } catch (error) {
      console.error('API Signin Error:', error);
      throw error;
    }
  },
};


