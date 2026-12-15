import { Injectable } from '@nestjs/common';
import { Activity, ActivityMethod } from 'nestjs-temporal-core';
import { RotationService } from '@gitroom/nestjs-libraries/database/prisma/rotations/rotation.service';

@Injectable()
@Activity()
export class RotationActivity {
  constructor(private _rotations: RotationService) {}

  @ActivityMethod()
  nextRotationSlot(id: string) {
    return this._rotations.nextRotationSlot(id);
  }

  @ActivityMethod()
  runRotationSlot(id: string, slot: string) {
    return this._rotations.runSlot(id, new Date(slot));
  }
}
