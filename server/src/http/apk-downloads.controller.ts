import { Body, CanActivate, Controller, Delete, ExecutionContext, Get, Injectable, Param, Post, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger'
import type { Request, Response } from 'express'
import { diskStorage } from 'multer'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { APK_MAX_SIZE, ApkDownloads } from '../apk-downloads'
import { Public } from './auth-guard'

const ApkUpload = FileInterceptor('file', {
  storage: diskStorage({
    destination: tmpdir(),
    filename: (_req, _file, callback) => callback(null, `think-meet-apk-${randomUUID()}`),
  }),
  limits: { fileSize: APK_MAX_SIZE, files: 1, fields: 2 },
})

/** Verifies the APK download password cookie before multer reads a large APK upload. */
@Injectable()
export class ApkAccessGuard implements CanActivate {
  constructor(private readonly apks: ApkDownloads) {}
  canActivate(context: ExecutionContext) {
    this.apks.assertAccess(context.switchToHttp().getRequest<Request>())
    return true
  }
}

@ApiTags('service')
@Controller('api/v1')
@Public()
export class ApkDownloadsController {
  constructor(private readonly apks: ApkDownloads) {}

  @Post('apks/unlock')
  unlock(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown) {
    return this.apks.unlock(req, res, body)
  }

  @Post('apks/lock')
  lock(@Res({ passthrough: true }) res: Response) {
    return this.apks.lock(res)
  }

  @Get('apks')
  @UseGuards(ApkAccessGuard)
  list() {
    return this.apks.list()
  }

  @Post('apks')
  @UseGuards(ApkAccessGuard)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        name: { type: 'string' },
      },
      required: ['file'],
    },
  })
  @UseInterceptors(ApkUpload)
  upload(@Req() req: Request, @UploadedFile() file: Express.Multer.File, @Body('name') name?: string) {
    return this.apks.upload(file, typeof name === 'string' ? name : undefined, req)
  }

  @Get('apks/:name/download')
  @UseGuards(ApkAccessGuard)
  async download(@Param('name') name: string, @Req() req: Request, @Res() res: Response) {
    await this.apks.download(name, req, res)
  }

  @Delete('apks/:name')
  @UseGuards(ApkAccessGuard)
  remove(@Param('name') name: string) {
    return this.apks.remove(name)
  }
}
