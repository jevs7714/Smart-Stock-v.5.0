import { api } from './api';
import { saveToken, removeToken } from './tokenStore';
import { syncAfterSignIn } from './authSync';

// Custom error class for authentication errors
export class AuthError extends Error {
  constructor(message: string, public code?: string) {
    super(message);
    this.name = 'AuthError';
  }
}

export async function signUp(email: string, password: string, displayName: string) {
  try {
    console.log('Attempting signup with:', { email, displayName });
    
    const res = await api.signup({ email, password, displayName });
    console.log('Signup response status:', res.status);
    
    const data = await res.json();
    console.log('Signup response data:', data);

    if (!res.ok || data.statusCode) {
      // Handle specific error cases
      if (data.message?.toLowerCase().includes('already exists') || 
          data.message?.toLowerCase().includes('already registered')) {
        throw new AuthError('Email already in use', 'auth/email-already-in-use');
      }
      if (data.message?.toLowerCase().includes('invalid email')) {
        throw new AuthError('Invalid email format', 'auth/invalid-email');
      }
      if (data.message?.toLowerCase().includes('firebase') || 
          data.message?.toLowerCase().includes('configuration')) {
        throw new AuthError('Server configuration error. Please contact support.', 'auth/server-config');
      }
      throw new AuthError(data.message || `Sign up failed (Status: ${res.status})`);
    }

    return data;
  } catch (error) {
    console.error('Signup error details:', error);
    
    if (error instanceof AuthError) throw error;
    
    // Handle network errors
    if (error instanceof TypeError && error.message.includes('network')) {
      throw new AuthError('Network error. Please check your connection and try again', 'auth/network-error');
    }
    
    if (error instanceof Error && error.message.includes('Failed to fetch')) {
      throw new AuthError('Cannot connect to server. Please check if the server is running', 'auth/server-unreachable');
    }
    
    throw new AuthError(`Sign up failed: ${error.message || 'Unknown error'}`);
  }
}

export async function signIn(email: string, password: string) {
  try {
    console.log('Attempting signin with email:', email);
    
    const res = await api.signin({ email, password });
    console.log('Signin response status:', res.status);
    
    const data = await res.json();
    console.log('Signin response data:', data);

    if (!res.ok || data.statusCode) {
      // Handle specific error cases
      if (data.message?.toLowerCase().includes('not found') || 
          data.message?.toLowerCase().includes('no user')) {
        throw new AuthError('User not found. Please check your email or sign up', 'auth/user-not-found');
      }
      if (data.message?.toLowerCase().includes('password') || 
          data.message?.toLowerCase().includes('credentials')) {
        throw new AuthError('Incorrect password. Please try again', 'auth/wrong-password');
      }
      if (data.message?.toLowerCase().includes('firebase') || 
          data.message?.toLowerCase().includes('configuration')) {
        throw new AuthError('Server configuration error. Please contact support.', 'auth/server-config');
      }
      throw new AuthError(data.message || `Sign in failed (Status: ${res.status})`);
    }

    // Save token and sync data
    console.log('Saving token and syncing data...');
    await saveToken(data.idToken);
    try {
      await syncAfterSignIn();
      console.log('Post-signin sync completed');
    } catch (e) {
      console.warn('Post-signin sync failed:', e);
      // Don't throw here - allow sign in to succeed even if sync fails
    }

    return {
      idToken: data.idToken,
      displayName: data.displayName || email.split('@')[0],
      email: data.email
    };
  } catch (error) {
    console.error('Signin error details:', error);
    
    if (error instanceof AuthError) throw error;
    
    // Handle network errors
    if (error instanceof TypeError && error.message.includes('network')) {
      throw new AuthError('Network error. Please check your connection and try again', 'auth/network-error');
    }
    
    if (error instanceof Error && error.message.includes('Failed to fetch')) {
      throw new AuthError('Cannot connect to server. Please check if the server is running', 'auth/server-unreachable');
    }
    
    throw new AuthError(`Sign in failed: ${error.message || 'Unknown error'}`);
  }
}

export async function signOut() {
  try {
    await removeToken();
  } catch (error) {
    console.error('Error during sign out:', error);
    throw new AuthError('Failed to sign out properly');
  }
}