import { Module } from '@nestjs/common';
import { SyncController } from './sync.controller';
import { FirebaseModule } from '../firebase/firebase.module';

@Module({
  imports: [FirebaseModule],
  controllers: [SyncController],
})
export class SyncModule {}





