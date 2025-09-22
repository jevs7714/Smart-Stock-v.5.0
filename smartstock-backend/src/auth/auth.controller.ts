import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { IsEmail, IsString, MinLength } from 'class-validator';
import { FirebaseService } from '../firebase/firebase.service';
import { getFirestore } from 'firebase-admin/firestore';

class SignUpDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(6)
  password: string;

  @IsString()
  @MinLength(2)
  displayName: string;
}

class SignInDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(6)
  password: string;
}

type InMemoryUser = {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
};

const users: InMemoryUser[] = [];

@Controller('auth')
export class AuthController {
  constructor(private readonly firebase: FirebaseService) {}
  @Post('signup')
  @HttpCode(HttpStatus.CREATED)
  async signUp(@Body() dto: SignUpDto) {
    const exists = users.find(u => u.email.toLowerCase() === dto.email.toLowerCase());
    if (exists) {
      return { message: 'Email already registered' };
    }

    try {
      // Create user in Firebase Auth (server-side)
      const userRecord = await this.firebase.auth().createUser({
        email: dto.email,
        password: dto.password,
        displayName: dto.displayName,
      });

      // Also mirror minimal info to in-memory list (demo only)
      const id = userRecord.uid;
      const passwordHash = Buffer.from(dto.password).toString('base64');
      users.push({ id, email: dto.email, displayName: dto.displayName, passwordHash });

      // Create Firestore profile document (users/{uid})
      await getFirestore().collection('users').doc(userRecord.uid).set({
        email: userRecord.email,
        displayName: userRecord.displayName,
        createdAt: new Date().toISOString(),
      });

      return {
        uid: userRecord.uid,
        email: userRecord.email,
        displayName: userRecord.displayName,
        emailVerified: userRecord.emailVerified,
        createdAt: userRecord.metadata.creationTime,
      };
    } catch (e: any) {
      const code = e?.code || 'unknown';
      const message = e?.message || 'Failed to create user';
      // Surface common Firebase errors as 400/409
      if (code === 'auth/email-already-exists') {
        return { statusCode: 409, message: 'Email already exists' };
      }
      if (code === 'auth/invalid-email') {
        return { statusCode: 400, message: 'Invalid email' };
      }
      if (code === 'auth/invalid-password') {
        return { statusCode: 400, message: 'Invalid password' };
      }
      if (code === 'auth/configuration-not-found') {
        return { statusCode: 500, message: 'Firebase Auth not configured for this project' };
      }
      return { statusCode: 500, message };
    }
  }

  @Post('signin')
  @HttpCode(HttpStatus.OK)
  async signIn(@Body() dto: SignInDto) {
    const apiKey = process.env.FIREBASE_WEB_API_KEY;
    if (!apiKey) {
      return { statusCode: 500, message: 'Missing FIREBASE_WEB_API_KEY in environment' };
    }

    const url = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: dto.email,
        password: dto.password,
        returnSecureToken: true,
      }),
    });

    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const message = data?.error?.message || 'Sign in failed';
      const statusCode = data?.error?.code || resp.status || 400;
      return { statusCode, message };
    }

    return {
      idToken: data.idToken,
      refreshToken: data.refreshToken,
      expiresIn: data.expiresIn,
      localId: data.localId,
      email: data.email,
    };
  }
}


