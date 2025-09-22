import { Controller, Get } from '@nestjs/common';
import { FirebaseService } from './firebase.service';
import { getFirestore } from 'firebase-admin/firestore';

@Controller('firebase')
export class FirebaseController {
  constructor(private readonly fb: FirebaseService) {}

  @Get('ping')
  ping() {
    return { ok: true, projectId: this.fb.getProjectId() };
  }

  @Get('test-write')
  async testWrite() {
    const now = new Date().toISOString();
    await getFirestore().collection('debug').doc('ping').set({ now });
    return { ok: true, wroteAt: now };
  }
}


