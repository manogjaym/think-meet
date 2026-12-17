import { Body, Controller, Get, Param, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import { ApiTags } from '@nestjs/swagger'
import { diskStorage } from 'multer'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { CLASS_NOTE_IMAGE_LIMIT, withClassNoteFile } from '../class-notes'
import { Homework } from '../homework'
import type { PublicUser } from '../types'
import { CurrentUser } from './auth-guard'

// AuthGuard runs before these interceptors, so an anonymous upload is rejected before the body is read.
const upload = (fieldSize: number) => FileInterceptor('file', {
  storage: diskStorage({ destination: tmpdir(), filename: (_req, _file, callback) => callback(null, `think-meet-homework-${randomUUID()}`) }),
  limits: { fileSize: CLASS_NOTE_IMAGE_LIMIT, files: 1, fields: 5, fieldSize, parts: 7 },
})
const PageUpload = upload(128)
// The marking carries its pen strokes as JSON next to the flattened image.
const MarkingUpload = upload(2_000_000)

/** classroom.homework */
@ApiTags('service')
@Controller('api/v1')
export class HomeworkController {
  constructor(readonly homework: Homework) {}
  @Get('homework/target') target(@CurrentUser() user: PublicUser) { return this.homework.target(user) }
  @Get('homework/students') students(@CurrentUser() user: PublicUser) { return this.homework.students(user) }
  @Get('homework')
  list(@CurrentUser() user: PublicUser, @Query('month') month?: string, @Query('studentId') studentId?: string) { return this.homework.list(user, month, studentId) }
  @Post('homework/:id/pages') @UseInterceptors(PageUpload)
  submit(@CurrentUser() user: PublicUser, @Param('id') id: string, @Body() fields: unknown, @UploadedFile() file?: Express.Multer.File) {
    return withClassNoteFile(file, () => this.homework.submitPage(user, id, fields, file))
  }
  @Post('homework/:id/subject') subject(@CurrentUser() user: PublicUser, @Param('id') id: string, @Body() body: unknown) { return this.homework.setSubject(user, id, body) }
  @Post('homework/:id/material') material(@CurrentUser() user: PublicUser, @Param('id') id: string) { return this.homework.material(user, id) }
  @Get('homework/pages/:id/marking') marking(@CurrentUser() user: PublicUser, @Param('id') id: string) { return this.homework.marking(user, id) }
  @Put('homework/pages/:id/marking') @UseInterceptors(MarkingUpload)
  saveMarking(@CurrentUser() user: PublicUser, @Param('id') id: string, @Body() fields: unknown, @UploadedFile() file?: Express.Multer.File) {
    return withClassNoteFile(file, () => this.homework.saveMarking(user, id, fields, file))
  }
}
