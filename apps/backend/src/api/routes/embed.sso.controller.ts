import { Body, Controller, HttpException, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ConsumeEmbedDto } from '@gitroom/nestjs-libraries/dtos/embed/embed.platform.dto';
import { EmbedPlatformService } from '@gitroom/backend/services/embed/embed.platform.service';

@ApiTags('Embed')
@Controller('/embed/sso')
export class EmbedSsoController {
  constructor(private _embedPlatformService: EmbedPlatformService) {}

  @Post('/consume')
  async consume(@Body() body: ConsumeEmbedDto) {
    const session = await this._embedPlatformService.consume(
      body.token,
      body.organizationId
    );
    if (!session) throw new HttpException('Unauthorized', 401);
    return session;
  }
}
