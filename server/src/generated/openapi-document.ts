// Generated from contracts/openapi.json. Do not edit.
export const OPENAPI_DOCUMENT = {
  "openapi": "3.0.3",
  "info": {
    "title": "Think Meet shared API",
    "version": "1.0.0",
    "description": "Canonical REST schemas shared by NestJS, React and KMP. Socket.IO is defined in realtime.json."
  },
  "x-contract-revision": 28,
  "servers": [
    {
      "url": "/api/v1"
    }
  ],
  "paths": {
    "/health": {
      "get": {
        "operationId": "health",
        "tags": [
          "health"
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "additionalProperties": true
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": []
      }
    },
    "/capabilities": {
      "get": {
        "operationId": "capabilities",
        "tags": [
          "capabilities"
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/CapabilitiesResponse"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": []
      }
    },
    "/auth/me": {
      "get": {
        "operationId": "authMe",
        "tags": [
          "auth"
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/User"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ]
      }
    },
    "/auth/login": {
      "post": {
        "operationId": "authLogin",
        "tags": [
          "auth"
        ],
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/User"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/LoginInput"
              }
            }
          }
        },
        "security": []
      }
    },
    "/auth/logout": {
      "post": {
        "operationId": "authLogout",
        "tags": [
          "auth"
        ],
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "additionalProperties": true
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ]
      }
    },
    "/students": {
      "get": {
        "operationId": "listStudents",
        "tags": [
          "students"
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "type": "array",
                  "items": {
                    "$ref": "#/components/schemas/User"
                  }
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.core"
      }
    },
    "/students/{studentId}/attendance": {
      "get": {
        "operationId": "listStudentAttendance",
        "tags": [
          "students"
        ],
        "description": "담당 학생의 월별 출결",
        "parameters": [
          {
            "name": "studentId",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          },
          {
            "name": "month",
            "in": "query",
            "required": true,
            "schema": {
              "type": "string",
              "pattern": "^[2-9]\\d{3}-(0[1-9]|1[0-2])$"
            }
          }
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/StudentAttendanceMonth"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.attendance"
      }
    },
    "/students/{studentId}/attendance/{lessonId}": {
      "put": {
        "operationId": "saveStudentAttendance",
        "tags": [
          "students"
        ],
        "description": "출결 수정 내용을 저장하고 수업이 속한 월의 출결을 반환",
        "parameters": [
          {
            "name": "studentId",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          },
          {
            "name": "lessonId",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/StudentAttendanceMonth"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.attendance",
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/StudentAttendanceInput"
              }
            }
          }
        }
      }
    },
    "/subjects": {
      "get": {
        "operationId": "listTeacherSubjects",
        "tags": [
          "lessons"
        ],
        "parameters": [
          {
            "name": "studentId",
            "in": "query",
            "required": false,
            "description": "When provided, returns only this student's enrolled subjects with the teacher (falls back to all teacher subjects if none are assigned).",
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ],
        "responses": {
          "200": {
            "description": "Signed-in teacher's subjects",
            "content": {
              "application/json": {
                "schema": {
                  "type": "array",
                  "items": {
                    "$ref": "#/components/schemas/TeacherSubject"
                  }
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.subjects"
      }
    },
    "/lessons": {
      "get": {
        "operationId": "listLessons",
        "tags": [
          "lessons"
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "type": "array",
                  "items": {
                    "$ref": "#/components/schemas/Lesson"
                  }
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.core"
      },
      "post": {
        "operationId": "createLesson",
        "tags": [
          "lessons"
        ],
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/Lesson"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/LessonInput"
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.core"
      }
    },
    "/lesson-series": {
      "post": {
        "operationId": "createLessonSeries",
        "tags": [
          "lessons"
        ],
        "description": "선생님이 반복 규칙으로 여러 수업을 한 번에 예약합니다. 하나라도 저장하지 못하면 아무 수업도 만들지 않습니다.",
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/LessonSeriesInput"
              }
            }
          }
        },
        "responses": {
          "201": {
            "description": "Created lessons in start order",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/LessonSeries"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.repeat-schedule"
      }
    },
    "/lesson-schedules": {
      "post": {
        "operationId": "createLessonSchedule",
        "tags": [
          "lessons"
        ],
        "description": "선생님이 담당 회원 한 명과의 1:1 화상 수업을 한 번 또는 매주 반복으로 만듭니다. 선생님의 다른 예정·진행 중 수업과 시간이 겹치면 CONFLICT(409)로 거부하며, skipConflicts가 true이면 겹치는 회차만 빼고 만듭니다.",
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/LessonScheduleInput"
              }
            }
          }
        },
        "responses": {
          "201": {
            "description": "Created lessons in start order",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/LessonSchedule"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.schedule"
      }
    },
    "/join/{code}": {
      "get": {
        "operationId": "resolveLesson",
        "tags": [
          "join"
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/Lesson"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.core",
        "parameters": [
          {
            "name": "code",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ]
      }
    },
    "/lessons/{id}": {
      "get": {
        "operationId": "getLesson",
        "tags": [
          "lessons"
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/Lesson"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.core",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ]
      },
      "patch": {
        "operationId": "updateLesson",
        "tags": [
          "lessons"
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/Lesson"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/LessonInput"
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.core",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ]
      }
    },
    "/lessons/{id}/cancel": {
      "post": {
        "operationId": "cancelLesson",
        "tags": [
          "lessons"
        ],
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/Lesson"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.core",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ]
      }
    },
    "/lessons/{id}/reschedule": {
      "post": {
        "operationId": "rescheduleLesson",
        "tags": [
          "lessons"
        ],
        "description": "수업을 만든 선생님이 예정 수업의 시작 시각을 바꿉니다. 바뀐 시각이 다른 수업과 겹치면 CONFLICT(409)로 거부하고 아무것도 바꾸지 않습니다.",
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/LessonRescheduleInput"
              }
            }
          }
        },
        "responses": {
          "201": {
            "description": "Rescheduled lessons in start order",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/LessonReschedule"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.schedule",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ]
      }
    },
    "/lessons/{id}/connected": {
      "post": {
        "operationId": "connectedLesson",
        "tags": [
          "lessons"
        ],
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/Lesson"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.core",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ]
      }
    },
    "/lessons/{id}/end": {
      "post": {
        "operationId": "endLesson",
        "tags": [
          "lessons"
        ],
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/Lesson"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.core",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ],
        "x-cleanup": true
      }
    },
    "/lessons/{id}/subject-switch": {
      "post": {
        "operationId": "switchLessonSubject",
        "tags": [
          "lessons"
        ],
        "description": "진행 중인 수업의 과목을 바꿉니다. 현재 수업을 종료하고 같은 제목·참여자로 새 과목의 진행 중 수업을 만듭니다. 종료한 수업의 nextLessonId가 새 수업을 가리킵니다.",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ],
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/LessonSubjectSwitchInput"
              }
            }
          }
        },
        "responses": {
          "201": {
            "description": "The new live lesson",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/Lesson"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.subject-switch"
      }
    },
    "/lessons/{id}/join": {
      "post": {
        "operationId": "joinLesson",
        "tags": [
          "lessons"
        ],
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/JoinResult"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.core",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ]
      }
    },
    "/lessons/{id}/leave": {
      "post": {
        "operationId": "leaveLesson",
        "tags": [
          "lessons"
        ],
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "additionalProperties": true
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.core",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ],
        "x-cleanup": true
      }
    },
    "/lessons/{id}/kick": {
      "post": {
        "operationId": "kickParticipant",
        "tags": [
          "lessons"
        ],
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "additionalProperties": true
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/KickInput"
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.core",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ]
      }
    },
    "/lessons/{id}/invites": {
      "post": {
        "operationId": "inviteStudents",
        "tags": [
          "lessons"
        ],
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/Lesson"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/InviteInput"
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.core",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ]
      }
    },
    "/lessons/{id}/snapshot": {
      "get": {
        "operationId": "getSnapshot",
        "tags": [
          "lessons"
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/MeetingSnapshot"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.core",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ]
      }
    },
    "/materials": {
      "get": {
        "operationId": "listMaterials",
        "tags": [
          "materials"
        ],
        "parameters": [
          {
            "name": "lessonId",
            "in": "query",
            "required": false,
            "description": "classroom.subject-storage: the teacher's own lesson. Returns materials stored under its subject plus unclassified ones; a lesson without a subject returns every material.",
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "type": "array",
                  "items": {
                    "$ref": "#/components/schemas/Material"
                  }
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.core"
      },
      "post": {
        "operationId": "uploadMaterial",
        "tags": [
          "materials"
        ],
        "parameters": [
          {
            "name": "lessonId",
            "in": "query",
            "required": false,
            "description": "classroom.subject-storage: the teacher's own lesson. The upload is stored under that lesson's subject.",
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ],
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/Material"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.core",
        "requestBody": {
          "required": true,
          "content": {
            "multipart/form-data": {
              "schema": {
                "type": "object",
                "properties": {
                  "file": {
                    "type": "string",
                    "format": "binary"
                  }
                },
                "required": [
                  "file"
                ]
              }
            }
          }
        }
      }
    },
    "/materials/{id}": {
      "delete": {
        "operationId": "deleteMaterial",
        "tags": [
          "materials"
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "additionalProperties": true
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.core",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ]
      }
    },
    "/materials/{id}/content": {
      "get": {
        "operationId": "getMaterialContent",
        "tags": [
          "materials"
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/octet-stream": {
                "schema": {
                  "type": "string",
                  "format": "binary"
                }
              }
            }
          },
          "206": {
            "description": "Partial byte range"
          },
          "416": {
            "description": "Invalid byte range"
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.core",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "lessonId",
            "in": "query",
            "required": false,
            "schema": {
              "type": "string"
            }
          }
        ]
      }
    },
    "/webhooks/livekit": {
      "post": {
        "operationId": "livekitWebhook",
        "tags": [
          "webhooks"
        ],
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "additionalProperties": true
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [],
        "requestBody": {
          "required": true,
          "content": {
            "application/webhook+json": {
              "schema": {
                "type": "object",
                "additionalProperties": true
              }
            }
          }
        },
        "description": "Raw signed LiveKit body; authentication remains signature-based."
      }
    },
    "/class-notes/target": {
      "get": {
        "operationId": "getClassNoteTarget",
        "tags": [
          "class notes"
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ClassNoteTarget"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.notes"
      }
    },
    "/class-notes/worksheets": {
      "get": {
        "operationId": "listClassNoteWorksheets",
        "tags": [
          "class notes"
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "type": "array",
                  "items": {
                    "$ref": "#/components/schemas/ClassNoteWorksheet"
                  }
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.notes",
        "parameters": [
          {
            "name": "month",
            "in": "query",
            "required": false,
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "lessonId",
            "in": "query",
            "required": false,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ]
      }
    },
    "/class-notes/lessons/{id}/worksheets": {
      "post": {
        "operationId": "submitClassNoteWorksheet",
        "tags": [
          "class notes"
        ],
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ClassNoteImage"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.notes",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ],
        "requestBody": {
          "required": true,
          "content": {
            "multipart/form-data": {
              "schema": {
                "type": "object",
                "properties": {
                  "file": {
                    "type": "string",
                    "format": "binary"
                  },
                  "requestId": {
                    "type": "string",
                    "format": "uuid"
                  }
                },
                "required": [
                  "file",
                  "requestId"
                ]
              }
            }
          }
        }
      }
    },
    "/class-notes/worksheets/{id}/correction": {
      "post": {
        "operationId": "submitClassNoteCorrection",
        "tags": [
          "class notes"
        ],
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ClassNoteImage"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.notes",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ],
        "requestBody": {
          "required": true,
          "content": {
            "multipart/form-data": {
              "schema": {
                "type": "object",
                "properties": {
                  "file": {
                    "type": "string",
                    "format": "binary"
                  },
                  "requestId": {
                    "type": "string",
                    "format": "uuid"
                  }
                },
                "required": [
                  "file",
                  "requestId"
                ]
              }
            }
          }
        }
      }
    },
    "/class-notes/captures": {
      "get": {
        "operationId": "listClassNoteCaptures",
        "tags": [
          "class notes"
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "type": "array",
                  "items": {
                    "$ref": "#/components/schemas/ClassNoteCapture"
                  }
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.notes"
      }
    },
    "/class-notes/lessons/{id}/captures": {
      "post": {
        "operationId": "saveClassNoteCapture",
        "tags": [
          "class notes"
        ],
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ClassNoteImage"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.notes",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ],
        "requestBody": {
          "required": true,
          "content": {
            "multipart/form-data": {
              "schema": {
                "type": "object",
                "properties": {
                  "file": {
                    "type": "string",
                    "format": "binary"
                  },
                  "requestId": {
                    "type": "string",
                    "format": "uuid"
                  },
                  "shareId": {
                    "type": "string",
                    "format": "uuid"
                  },
                  "page": {
                    "type": "integer",
                    "minimum": 1
                  },
                  "admissionId": {
                    "type": "string",
                    "format": "uuid"
                  }
                },
                "required": [
                  "file",
                  "requestId",
                  "shareId",
                  "page",
                  "admissionId"
                ]
              }
            }
          }
        }
      }
    },
    "/class-notes/images/{id}": {
      "get": {
        "operationId": "getClassNoteImage",
        "tags": [
          "class notes"
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "image/jpeg": {
                "schema": {
                  "type": "string",
                  "format": "binary"
                }
              },
              "image/png": {
                "schema": {
                  "type": "string",
                  "format": "binary"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.notes",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ]
      }
    },
    "/lessons/{id}/prejoin": {
      "get": {
        "operationId": "getPrejoinStatus",
        "tags": [
          "lessons"
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/PrejoinStatus"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.prejoin",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ]
      }
    },
    "/lessons/{id}/waiting/{clientId}": {
      "put": {
        "operationId": "renewPrejoinWait",
        "tags": [
          "lessons"
        ],
        "responses": {
          "204": {
            "description": "Waiting presence renewed"
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.prejoin",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          },
          {
            "name": "clientId",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ]
      },
      "delete": {
        "operationId": "clearPrejoinWait",
        "tags": [
          "lessons"
        ],
        "responses": {
          "204": {
            "description": "Waiting presence cleared"
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.prejoin",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          },
          {
            "name": "clientId",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ]
      }
    },
    "/lessons/{id}/recordings": {
      "post": {
        "operationId": "createLessonRecording",
        "tags": [
          "recordings"
        ],
        "description": "선생님 앱이 녹화한 수업 화면의 업로드를 시작합니다. 같은 requestId는 기존 업로드 상태를 반환합니다.",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ],
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/LessonRecordingInput"
              }
            }
          }
        },
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/LessonRecording"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.recording"
      }
    },
    "/recordings": {
      "get": {
        "operationId": "listLessonRecordings",
        "tags": [
          "recordings"
        ],
        "description": "본인이 녹화한 수업 화면 중 보관 기간(30일)이 지나지 않은 항목을 최신순으로 반환합니다.",
        "parameters": [
          {
            "name": "lessonId",
            "in": "query",
            "required": false,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "type": "array",
                  "items": {
                    "$ref": "#/components/schemas/LessonRecording"
                  }
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.recording"
      }
    },
    "/recordings/{id}/content": {
      "put": {
        "operationId": "uploadLessonRecordingChunk",
        "tags": [
          "recordings"
        ],
        "description": "offset 위치부터 chunkSize 바이트(마지막 조각은 남은 크기)를 올립니다. 이미 받은 조각을 다시 보내면 현재 상태를 반환합니다.",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          },
          {
            "name": "offset",
            "in": "query",
            "required": true,
            "schema": {
              "type": "integer",
              "format": "int64",
              "minimum": 0
            }
          }
        ],
        "requestBody": {
          "required": true,
          "content": {
            "application/octet-stream": {
              "schema": {
                "type": "string",
                "format": "binary"
              }
            }
          }
        },
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/LessonRecording"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.recording"
      },
      "get": {
        "operationId": "getLessonRecordingContent",
        "tags": [
          "recordings"
        ],
        "description": "업로드를 마친 녹화 영상을 Range 요청과 함께 재생합니다. 브라우저 video 요소처럼 헤더를 보낼 수 없는 경우 platform·contractRevision 쿼리로 기능 지원 정보를 전달합니다.",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          },
          {
            "name": "platform",
            "in": "query",
            "required": false,
            "schema": {
              "type": "string",
              "enum": [
                "web",
                "android",
                "ios"
              ]
            }
          },
          {
            "name": "contractRevision",
            "in": "query",
            "required": false,
            "schema": {
              "type": "integer",
              "minimum": 0
            }
          }
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "video/mp4": {
                "schema": {
                  "type": "string",
                  "format": "binary"
                }
              }
            }
          },
          "206": {
            "description": "Partial byte range"
          },
          "416": {
            "description": "Invalid byte range"
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.recording"
      }
    },
    "/observations": {
      "get": {
        "operationId": "listObservations",
        "tags": [
          "lessons"
        ],
        "description": "참관 계정이 볼 수 있는 예정·진행 중 수업입니다. 관리자는 모든 수업, 학부모는 자녀가 참여하는 수업을 받습니다.",
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "type": "array",
                  "items": {
                    "$ref": "#/components/schemas/ObservationLesson"
                  }
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "meeting.observer"
      }
    },
    "/lessons/{id}/observe": {
      "post": {
        "operationId": "observeLesson",
        "tags": [
          "lessons"
        ],
        "description": "진행 중인 수업에 숨김 참관자로 들어가는 LiveKit 토큰을 받습니다. 참관자는 영상·음성·데이터를 보내지 않습니다.",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ],
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ObserveResult"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "meeting.observer"
      }
    },
    "/homework/target": {
      "get": {
        "operationId": "getHomeworkTarget",
        "tags": [
          "homework"
        ],
        "description": "학생이 지금 숙제를 낼 기본 수업(가장 마지막으로 했던 수업 우선)과 변경 가능한 수업 목록, 고를 수 있는 과목입니다.",
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/HomeworkTarget"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.homework"
      }
    },
    "/homework": {
      "get": {
        "operationId": "listHomework",
        "tags": [
          "homework"
        ],
        "description": "학생은 자신이 낸 숙제를, 선생님은 studentId로 고른 담당 회원이 자신에게 낸 숙제를 최근 순으로 받습니다. month(YYYY-MM, 한국 시간)로 제출 월을 한정합니다.",
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "type": "array",
                  "items": {
                    "$ref": "#/components/schemas/Homework"
                  }
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.homework",
        "parameters": [
          {
            "name": "month",
            "in": "query",
            "required": false,
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "studentId",
            "in": "query",
            "required": false,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ]
      }
    },
    "/homework/students": {
      "get": {
        "operationId": "listHomeworkStudents",
        "tags": [
          "homework"
        ],
        "description": "선생님의 담당 회원과 회원별 첨삭 대기·첨삭 완료 숙제 수입니다.",
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "type": "array",
                  "items": {
                    "$ref": "#/components/schemas/HomeworkStudent"
                  }
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.homework"
      }
    },
    "/homework/{id}/pages": {
      "post": {
        "operationId": "submitHomeworkPage",
        "tags": [
          "homework"
        ],
        "description": "학생이 숙제 한 건(id는 클라이언트가 만든 UUID)에 사진 한 장을 더합니다. 첫 장이 과목과 받는 선생님을 정하고 한 건은 10장까지입니다.",
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ClassNoteImage"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.homework",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ],
        "requestBody": {
          "required": true,
          "content": {
            "multipart/form-data": {
              "schema": {
                "type": "object",
                "properties": {
                  "file": {
                    "type": "string",
                    "format": "binary"
                  },
                  "requestId": {
                    "type": "string",
                    "format": "uuid"
                  },
                  "page": {
                    "type": "integer",
                    "minimum": 1,
                    "maximum": 10
                  },
                  "subjectId": {
                    "type": "string",
                    "format": "uuid"
                  },
                  "lessonId": {
                    "type": "string",
                    "format": "uuid",
                    "description": "학생이 첫 장에서 고른 제출 대상 수업 ID. 생략하면 기본 대상 수업(가장 마지막으로 했던 수업 우선)을 사용합니다."
                  }
                },
                "required": [
                  "file",
                  "requestId",
                  "page"
                ]
              }
            }
          }
        }
      }
    },
    "/homework/{id}/subject": {
      "post": {
        "operationId": "setHomeworkSubject",
        "tags": [
          "homework"
        ],
        "description": "선생님이 과목 없이 제출된 숙제의 과목을 정하거나 바꿉니다.",
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/Homework"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.homework",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ],
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/HomeworkSubjectInput"
              }
            }
          }
        }
      }
    },
    "/homework/{id}/material": {
      "post": {
        "operationId": "openHomeworkMaterial",
        "tags": [
          "homework"
        ],
        "description": "선생님이 수업 중 화면에 띄울 수 있도록 숙제 사진(첨삭이 있으면 첨삭본)을 쪽별 PDF 자료로 만듭니다. 자료 목록에는 나오지 않으며 document.open으로 엽니다.",
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/Material"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.homework",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ]
      }
    },
    "/homework/pages/{id}/marking": {
      "get": {
        "operationId": "getHomeworkMarking",
        "tags": [
          "homework"
        ],
        "description": "선생님이 이어서 고칠 수 있도록 저장한 판서를 돌려줍니다. 첨삭이 없으면 빈 판서입니다.",
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/HomeworkMarking"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.homework",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ]
      },
      "put": {
        "operationId": "saveHomeworkMarking",
        "tags": [
          "homework"
        ],
        "description": "선생님이 한 장의 첨삭(판서를 합친 이미지와 판서 데이터)을 저장합니다. 이전 첨삭을 바꾸며, draft가 true이면 학생에게 보이지 않습니다.",
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ClassNoteImage"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.homework",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ],
        "requestBody": {
          "required": true,
          "content": {
            "multipart/form-data": {
              "schema": {
                "type": "object",
                "properties": {
                  "file": {
                    "type": "string",
                    "format": "binary"
                  },
                  "requestId": {
                    "type": "string",
                    "format": "uuid"
                  },
                  "draft": {
                    "type": "boolean"
                  },
                  "strokes": {
                    "type": "string",
                    "description": "JSON array of HomeworkStroke."
                  }
                },
                "required": [
                  "file",
                  "requestId",
                  "draft"
                ]
              }
            }
          }
        }
      }
    },
    "/lesson-schedules/{seriesId}": {
      "put": {
        "operationId": "replaceLessonSchedule",
        "tags": [
          "lessons"
        ],
        "description": "선생님이 회원의 반복 화상 스케줄(요일·시간·기간)을 바꿉니다. 지난 수업과 진행 중인 수업은 그대로 두고, 아직 시작하지 않은 예정 수업을 새 일정으로 옮깁니다. 새 일정이 더 짧으면 남는 수업은 취소하고 더 길면 수업을 더 만듭니다. 겹침 처리는 createLessonSchedule과 같습니다. repeat은 필수이며 studentId는 스케줄의 회원이어야 합니다.",
        "parameters": [
          {
            "name": "seriesId",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/LessonSchedule"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.schedule-edit",
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/LessonScheduleInput"
              }
            }
          }
        }
      },
      "delete": {
        "operationId": "cancelLessonSchedule",
        "tags": [
          "lessons"
        ],
        "description": "선생님이 회원의 반복 화상 스케줄에서 아직 시작하지 않은 예정 수업을 모두 취소합니다. 응답은 취소한 수업입니다.",
        "parameters": [
          {
            "name": "seriesId",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/LessonReschedule"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "classroom.schedule-edit"
      }
    },
    "/trial-lessons": {
      "post": {
        "operationId": "createTrialLesson",
        "tags": [
          "service"
        ],
        "x-feature": "classroom.trial-lesson",
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/TrialLessonInput"
              }
            }
          }
        },
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/TrialLessonLink"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ]
      }
    },
    "/lessons/{id}/trial-link": {
      "get": {
        "operationId": "getTrialLessonLink",
        "tags": [
          "service"
        ],
        "x-feature": "classroom.trial-lesson",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/TrialLessonLink"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ]
      }
    },
    "/lessons/{id}/trial-link/rotate": {
      "post": {
        "operationId": "rotateTrialLessonLink",
        "tags": [
          "service"
        ],
        "x-feature": "classroom.trial-lesson",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ],
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/TrialLessonLink"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ]
      }
    },
    "/trial/{token}": {
      "get": {
        "operationId": "getTrialLesson",
        "tags": [
          "service"
        ],
        "x-feature": "classroom.trial-lesson",
        "parameters": [
          {
            "name": "token",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/TrialLessonInfo"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": []
      }
    },
    "/trial/{token}/enter": {
      "post": {
        "operationId": "enterTrialLesson",
        "tags": [
          "service"
        ],
        "x-feature": "classroom.trial-lesson",
        "parameters": [
          {
            "name": "token",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ],
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/TrialEnterResult"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": []
      }
    },
    "/apks/unlock": {
      "post": {
        "operationId": "unlockApkDownloads",
        "tags": [
          "service"
        ],
        "x-feature": "app.apk-downloads",
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/ApkUnlockInput"
              }
            }
          }
        },
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ApkOkResponse"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": []
      }
    },
    "/apks/lock": {
      "post": {
        "operationId": "lockApkDownloads",
        "tags": [
          "service"
        ],
        "x-feature": "app.apk-downloads",
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ApkOkResponse"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": []
      }
    },
    "/apks": {
      "get": {
        "operationId": "listApkDownloads",
        "tags": [
          "service"
        ],
        "x-feature": "app.apk-downloads",
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ApkListResponse"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": []
      },
      "post": {
        "operationId": "uploadApkDownload",
        "tags": [
          "service"
        ],
        "x-feature": "app.apk-downloads",
        "requestBody": {
          "required": true,
          "content": {
            "multipart/form-data": {
              "schema": {
                "type": "object",
                "properties": {
                  "file": {
                    "type": "string",
                    "format": "binary"
                  },
                  "name": {
                    "type": "string"
                  }
                },
                "required": [
                  "file"
                ]
              }
            }
          }
        },
        "responses": {
          "201": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ApkFile"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": []
      }
    },
    "/apks/{name}/download": {
      "get": {
        "operationId": "downloadApkFile",
        "tags": [
          "service"
        ],
        "x-feature": "app.apk-downloads",
        "parameters": [
          {
            "name": "name",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/vnd.android.package-archive": {
                "schema": {
                  "type": "string",
                  "format": "binary"
                }
              }
            }
          },
          "206": {
            "description": "Partial byte range"
          },
          "416": {
            "description": "Invalid byte range"
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": []
      }
    },
    "/apks/{name}": {
      "delete": {
        "operationId": "deleteApkDownload",
        "tags": [
          "service"
        ],
        "x-feature": "app.apk-downloads",
        "parameters": [
          {
            "name": "name",
            "in": "path",
            "required": true,
            "schema": {
              "type": "string"
            }
          }
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ApkOkResponse"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": []
      }
    },
    "/teacher/notifications": {
      "get": {
        "operationId": "getTeacherNotifications",
        "tags": [
          "notifications"
        ],
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/TeacherNotifications"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "teacher.notifications"
      },
      "put": {
        "operationId": "updateNotificationSetting",
        "tags": [
          "notifications"
        ],
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/NotificationUpdate"
              }
            }
          }
        },
        "responses": {
          "200": {
            "description": "Success",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/NotificationSettings"
                }
              }
            }
          },
          "default": {
            "description": "API error",
            "content": {
              "application/json": {
                "schema": {
                  "$ref": "#/components/schemas/ErrorResponse"
                }
              }
            }
          }
        },
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "x-feature": "teacher.notifications"
      }
    }
  },
  "components": {
    "securitySchemes": {
      "sessionCookie": {
        "type": "apiKey",
        "in": "cookie",
        "name": "think_meet_session"
      }
    },
    "schemas": {
      "Role": {
        "type": "string",
        "enum": [
          "teacher",
          "student",
          "admin",
          "parent"
        ],
        "x-additive-enum": true,
        "description": "admin·parent는 수업을 보기만 하는 참관 계정입니다(meeting.observer). 참관자는 다른 참여자에게 보이지 않습니다."
      },
      "LessonAccessMode": {
        "type": "string",
        "enum": [
          "INVITE_ONLY",
          "OPEN"
        ]
      },
      "User": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string"
          },
          "username": {
            "type": "string"
          },
          "name": {
            "type": "string"
          },
          "role": {
            "$ref": "#/components/schemas/Role"
          },
          "guest": {
            "type": "boolean",
            "description": "무료체험 링크로 참여한 비회원 게스트 계정 여부(classroom.trial-lesson)"
          },
          "subjects": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/TeacherSubject"
            },
            "description": "담당 학생 목록(GET /students)에서 반환하는 학생 수강 과목(지면·디지털 종류 포함)"
          }
        },
        "required": [
          "id",
          "username",
          "name",
          "role"
        ],
        "x-kotlin-helper": "user"
      },
      "LessonParticipant": {
        "type": "object",
        "properties": {
          "userId": {
            "type": "string"
          },
          "joinedAt": {
            "type": "string",
            "format": "date-time"
          }
        },
        "required": [
          "userId",
          "joinedAt"
        ]
      },
      "Attendance": {
        "type": "object",
        "properties": {
          "userId": {
            "type": "string"
          },
          "joinedAt": {
            "type": "string",
            "format": "date-time"
          },
          "leftAt": {
            "type": "string",
            "format": "date-time",
            "nullable": true,
            "default": null
          }
        },
        "required": [
          "userId",
          "joinedAt",
          "leftAt"
        ]
      },
      "SubjectKind": {
        "type": "string",
        "enum": [
          "paper",
          "digital"
        ]
      },
      "TeacherSubject": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "format": "uuid"
          },
          "name": {
            "type": "string"
          },
          "kind": {
            "$ref": "#/components/schemas/SubjectKind",
            "description": "과목 종류: paper(지면) 또는 digital(디지털)"
          }
        },
        "required": [
          "id",
          "name"
        ]
      },
      "Lesson": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string"
          },
          "title": {
            "type": "string"
          },
          "description": {
            "type": "string",
            "default": ""
          },
          "accessMode": {
            "allOf": [
              {
                "$ref": "#/components/schemas/LessonAccessMode"
              }
            ],
            "default": "INVITE_ONLY"
          },
          "teacher": {
            "$ref": "#/components/schemas/User"
          },
          "subject": {
            "$ref": "#/components/schemas/TeacherSubject"
          },
          "instruction": {
            "$ref": "#/components/schemas/LessonInstruction"
          },
          "students": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/User"
            },
            "default": []
          },
          "startsAt": {
            "type": "string",
            "format": "date-time"
          },
          "endsAt": {
            "type": "string",
            "format": "date-time",
            "nullable": true,
            "default": null
          },
          "status": {
            "type": "string",
            "enum": [
              "SCHEDULED",
              "LIVE",
              "ENDED",
              "CANCELLED"
            ]
          },
          "code": {
            "type": "string"
          },
          "startedAt": {
            "type": "string",
            "format": "date-time",
            "nullable": true,
            "default": null
          },
          "endedAt": {
            "type": "string",
            "format": "date-time",
            "nullable": true,
            "default": null
          },
          "nextLessonId": {
            "type": "string",
            "format": "uuid",
            "description": "과목 변경으로 종료된 수업이면 이어지는 새 수업 ID(classroom.subject-switch)"
          },
          "participants": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/LessonParticipant"
            },
            "default": []
          },
          "attendance": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/Attendance"
            },
            "default": []
          },
          "seriesId": {
            "type": "string",
            "format": "uuid",
            "description": "반복으로 함께 만든 수업을 묶는 ID(classroom.schedule). 한 번만 만든 수업에는 없습니다."
          },
          "trial": {
            "type": "boolean",
            "description": "무료체험 고객 1회성 수업 여부(classroom.trial-lesson)"
          }
        },
        "required": [
          "id",
          "title",
          "description",
          "teacher",
          "students",
          "startsAt",
          "endsAt",
          "status",
          "code",
          "startedAt",
          "endedAt"
        ],
        "x-kotlin-helper": "lesson"
      },
      "LessonInput": {
        "type": "object",
        "properties": {
          "title": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "subjectId": {
            "type": "string",
            "format": "uuid",
            "nullable": true,
            "description": "Omit on update to preserve the subject. Revision 15+ clients (classroom.subject-storage) must send a subject when creating and cannot clear it; older clients may still omit it or send null."
          },
          "description": {
            "type": "string",
            "default": "",
            "maxLength": 5000
          },
          "startsAt": {
            "type": "string",
            "format": "date-time"
          },
          "endsAt": {
            "type": "string",
            "format": "date-time",
            "nullable": true
          },
          "accessMode": {
            "allOf": [
              {
                "$ref": "#/components/schemas/LessonAccessMode"
              }
            ],
            "default": "INVITE_ONLY"
          },
          "studentIds": {
            "type": "array",
            "items": {
              "type": "string",
              "format": "uuid"
            },
            "default": [],
            "maxItems": 100
          }
        },
        "required": [
          "title",
          "startsAt",
          "endsAt"
        ]
      },
      "JoinResult": {
        "type": "object",
        "properties": {
          "waiting": {
            "type": "boolean"
          },
          "lesson": {
            "$ref": "#/components/schemas/Lesson"
          },
          "token": {
            "type": "string"
          },
          "livekitUrl": {
            "type": "string"
          },
          "admissionId": {
            "type": "string",
            "format": "uuid"
          }
        },
        "required": [
          "waiting",
          "lesson"
        ]
      },
      "Material": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string"
          },
          "name": {
            "type": "string"
          },
          "type": {
            "type": "string",
            "enum": [
              "media",
              "document"
            ]
          },
          "size": {
            "type": "integer",
            "format": "int64"
          },
          "duration": {
            "type": "number",
            "format": "double",
            "nullable": true
          },
          "pages": {
            "type": "integer",
            "nullable": true
          },
          "createdAt": {
            "type": "string",
            "format": "date-time"
          },
          "subject": {
            "$ref": "#/components/schemas/TeacherSubject",
            "description": "Subject the material is stored under (classroom.subject-storage). Omitted for unclassified materials."
          }
        },
        "required": [
          "id",
          "name",
          "type",
          "size",
          "createdAt"
        ]
      },
      "Share": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string"
          },
          "type": {
            "type": "string",
            "enum": [
              "screen",
              "media",
              "document"
            ]
          },
          "ownerId": {
            "type": "string"
          },
          "materialId": {
            "type": "string"
          },
          "material": {
            "$ref": "#/components/schemas/Material"
          },
          "page": {
            "type": "integer",
            "default": 1
          },
          "playing": {
            "type": "boolean",
            "default": false
          },
          "position": {
            "type": "number",
            "format": "double",
            "default": 0
          },
          "updatedAt": {
            "type": "string",
            "format": "date-time"
          },
          "assistanceId": {
            "type": "string"
          }
        },
        "required": [
          "id",
          "type",
          "ownerId",
          "page",
          "playing",
          "position",
          "updatedAt"
        ]
      },
      "Point": {
        "type": "object",
        "properties": {
          "x": {
            "type": "number",
            "format": "double",
            "minimum": 0,
            "maximum": 1
          },
          "y": {
            "type": "number",
            "format": "double",
            "minimum": 0,
            "maximum": 1
          }
        },
        "required": [
          "x",
          "y"
        ]
      },
      "Stroke": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string"
          },
          "authorId": {
            "type": "string"
          },
          "shareId": {
            "type": "string"
          },
          "page": {
            "type": "integer"
          },
          "tool": {
            "type": "string",
            "enum": [
              "pen",
              "highlighter"
            ]
          },
          "color": {
            "type": "string"
          },
          "points": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/Point"
            }
          },
          "deleted": {
            "type": "boolean",
            "default": false
          }
        },
        "required": [
          "id",
          "authorId",
          "shareId",
          "page",
          "tool",
          "color",
          "points",
          "deleted"
        ]
      },
      "PreviewStroke": {
        "type": "object",
        "properties": {
          "shareId": {
            "type": "string"
          },
          "page": {
            "type": "integer"
          },
          "tool": {
            "type": "string",
            "enum": [
              "pen",
              "highlighter"
            ]
          },
          "color": {
            "type": "string"
          },
          "points": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/Point"
            }
          },
          "authorId": {
            "type": "string"
          }
        },
        "required": [
          "shareId",
          "page",
          "tool",
          "color",
          "points"
        ]
      },
      "StrokePreview": {
        "type": "object",
        "properties": {
          "lessonId": {
            "type": "string"
          },
          "shareId": {
            "type": "string"
          },
          "page": {
            "type": "integer"
          },
          "tool": {
            "type": "string",
            "enum": [
              "pen",
              "highlighter"
            ]
          },
          "color": {
            "type": "string"
          },
          "points": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/Point"
            }
          },
          "authorId": {
            "type": "string"
          }
        },
        "required": [
          "lessonId",
          "shareId",
          "page",
          "tool",
          "color",
          "points"
        ]
      },
      "MeetingParticipant": {
        "type": "object",
        "properties": {
          "user": {
            "$ref": "#/components/schemas/User"
          },
          "online": {
            "type": "boolean",
            "default": false
          },
          "raised": {
            "type": "boolean",
            "default": false
          },
          "annotationAllowed": {
            "type": "boolean",
            "description": "이 참여자가 지금 판서할 수 있는지 나타냅니다. 선생님과 수업 모드가 없는 수업은 항상 true입니다. 값이 없으면 구버전 서버이므로 기존처럼 판서를 허용합니다."
          }
        },
        "required": [
          "user",
          "online",
          "raised"
        ]
      },
      "ChatMessage": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string"
          },
          "clientId": {
            "type": "string"
          },
          "userId": {
            "type": "string"
          },
          "userName": {
            "type": "string"
          },
          "text": {
            "type": "string"
          },
          "createdAt": {
            "type": "string",
            "format": "date-time"
          }
        },
        "required": [
          "id",
          "clientId",
          "userId",
          "userName",
          "text",
          "createdAt"
        ]
      },
      "LessonInstruction": {
        "type": "object",
        "properties": {
          "phase": {
            "type": "string",
            "enum": [
              "preparing",
              "classroom",
              "mirroring"
            ]
          },
          "startedAt": {
            "type": "string",
            "format": "date-time",
            "nullable": true
          }
        },
        "required": [
          "phase",
          "startedAt"
        ]
      },
      "MeetingSnapshot": {
        "type": "object",
        "properties": {
          "lessonId": {
            "type": "string"
          },
          "lesson": {
            "$ref": "#/components/schemas/Lesson"
          },
          "instruction": {
            "$ref": "#/components/schemas/LessonInstruction"
          },
          "participants": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/MeetingParticipant"
            },
            "default": []
          },
          "messages": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/ChatMessage"
            },
            "default": []
          },
          "share": {
            "allOf": [
              {
                "$ref": "#/components/schemas/Share"
              }
            ],
            "nullable": true,
            "default": null
          },
          "strokes": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/Stroke"
            },
            "default": []
          },
          "seq": {
            "type": "integer",
            "format": "int64",
            "default": 0
          },
          "serverTime": {
            "type": "string",
            "format": "date-time"
          },
          "assistance": {
            "allOf": [
              {
                "$ref": "#/components/schemas/AssistanceSession"
              }
            ],
            "nullable": true
          },
          "privateLesson": {
            "$ref": "#/components/schemas/PrivateLesson"
          }
        },
        "required": [
          "lessonId",
          "lesson",
          "participants",
          "messages",
          "share",
          "strokes",
          "seq",
          "serverTime"
        ]
      },
      "RealtimeError": {
        "type": "object",
        "properties": {
          "code": {
            "type": "string",
            "default": "CONNECTION"
          },
          "message": {
            "type": "string",
            "default": "연결을 확인해 주세요."
          }
        },
        "required": [
          "code",
          "message"
        ]
      },
      "ErrorResponse": {
        "type": "object",
        "properties": {
          "code": {
            "type": "string"
          },
          "message": {
            "type": "string"
          }
        },
        "required": [
          "code",
          "message"
        ]
      },
      "ErrorCode": {
        "type": "string",
        "description": "서버가 ErrorResponse.code·RealtimeError.code에 보내는 값의 전체 목록입니다. 두 code 필드는 호환성을 위해 string으로 유지하며, 새 코드는 이 목록에 추가한 뒤 사용합니다.",
        "enum": [
          "ACCOUNT",
          "ANNOTATION_NOT_ALLOWED",
          "ASSISTANCE_BUSY",
          "ASSISTANCE_UNAVAILABLE",
          "CANCELLED",
          "CLIENT_UPDATE_REQUIRED",
          "CONFLICT",
          "CONNECTION",
          "CONSENT_REQUIRED",
          "ENDED",
          "FEATURE_UNAVAILABLE",
          "FILE_TOO_LARGE",
          "FORBIDDEN",
          "INTERNAL",
          "INVALID",
          "INVALID_CREDENTIALS",
          "INVALID_FILE",
          "INVALID_MATERIAL",
          "INVALID_SIGNATURE",
          "KICKED",
          "LESSON_MODE_CHANGED",
          "LESSON_MODE_REQUIRED",
          "LESSON_NOT_STARTED",
          "LIVE",
          "MATERIAL_IN_USE",
          "NOTE_SHARE_CHANGED",
          "NOTE_TARGET_CHANGED",
          "NOT_CONNECTED",
          "NOT_FOUND",
          "NOT_READY",
          "NO_SHARE",
          "PARTICIPANT_UNAVAILABLE",
          "PRIVATE_LESSON_ACTIVE",
          "RATE_LIMIT",
          "RECORDING_OFFSET",
          "REQUEST_FAILED",
          "SCREEN_NOT_PUBLISHED",
          "SHARE_BUSY",
          "STALE_ASSISTANCE",
          "STALE_GEOMETRY",
          "STALE_SHARE",
          "UNAUTHENTICATED",
          "UNKNOWN_COMMAND",
          "UNSUPPORTED_CODEC",
          "UNSUPPORTED_FILE",
          "UPLOAD_CANCELLED",
          "VALIDATION",
          "WAITING"
        ]
      },
      "LoginInput": {
        "type": "object",
        "properties": {
          "username": {
            "type": "string",
            "minLength": 1,
            "maxLength": 100
          },
          "password": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "username",
          "password"
        ]
      },
      "KickInput": {
        "type": "object",
        "properties": {
          "userId": {
            "type": "string",
            "format": "uuid"
          }
        },
        "required": [
          "userId"
        ]
      },
      "InviteInput": {
        "type": "object",
        "properties": {
          "studentIds": {
            "type": "array",
            "items": {
              "type": "string",
              "format": "uuid"
            },
            "minItems": 1,
            "maxItems": 100
          }
        },
        "required": [
          "studentIds"
        ]
      },
      "SubscribeInput": {
        "type": "object",
        "properties": {
          "lessonId": {
            "type": "string",
            "format": "uuid"
          }
        },
        "required": [
          "lessonId"
        ]
      },
      "CommandEnvelope": {
        "type": "object",
        "properties": {
          "lessonId": {
            "type": "string",
            "format": "uuid"
          },
          "type": {
            "type": "string",
            "minLength": 1,
            "maxLength": 100
          },
          "payload": {
            "type": "object",
            "additionalProperties": true,
            "default": {}
          },
          "requestId": {
            "type": "string",
            "maxLength": 100
          },
          "expectedShareId": {
            "type": "string",
            "format": "uuid",
            "description": "For share.stop, only stop the currently selected share if it has this ID. Omitted by legacy clients. Supported since revision 5."
          }
        },
        "required": [
          "lessonId",
          "type"
        ]
      },
      "SuccessAck": {
        "type": "object",
        "properties": {
          "ok": {
            "type": "boolean",
            "enum": [
              true
            ],
            "default": true
          },
          "snapshot": {
            "$ref": "#/components/schemas/MeetingSnapshot"
          }
        },
        "required": [
          "ok",
          "snapshot"
        ]
      },
      "ErrorAck": {
        "type": "object",
        "properties": {
          "ok": {
            "type": "boolean",
            "enum": [
              false
            ],
            "default": false
          },
          "error": {
            "$ref": "#/components/schemas/RealtimeError"
          }
        },
        "required": [
          "ok",
          "error"
        ]
      },
      "CommandAck": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/SuccessAck"
          },
          {
            "$ref": "#/components/schemas/ErrorAck"
          }
        ]
      },
      "AppReleaseInfo": {
        "type": "object",
        "description": "Latest deployed date-based release version and whether clients older than this build must update.",
        "properties": {
          "version": {
            "type": "string",
            "minLength": 1
          },
          "build": {
            "type": "integer",
            "minimum": 1
          },
          "forceUpdate": {
            "type": "boolean"
          }
        },
        "required": [
          "version",
          "build",
          "forceUpdate"
        ]
      },
      "CapabilitiesResponse": {
        "type": "object",
        "properties": {
          "contractRevision": {
            "type": "integer",
            "minimum": 0
          },
          "features": {
            "type": "object",
            "additionalProperties": {
              "type": "boolean"
            }
          },
          "release": {
            "$ref": "#/components/schemas/AppReleaseInfo"
          }
        },
        "required": [
          "contractRevision",
          "features"
        ]
      },
      "ChatSendPayload": {
        "type": "object",
        "properties": {
          "text": {
            "type": "string",
            "minLength": 1,
            "maxLength": 2000
          },
          "clientId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 100
          }
        },
        "required": [
          "text",
          "clientId"
        ]
      },
      "HandSetPayload": {
        "type": "object",
        "properties": {
          "raised": {
            "type": "boolean"
          }
        },
        "required": [
          "raised"
        ]
      },
      "LessonModeSetPayload": {
        "type": "object",
        "properties": {
          "mode": {
            "type": "string",
            "enum": [
              "classroom",
              "mirroring"
            ]
          },
          "expectedMode": {
            "type": "string",
            "enum": [
              "classroom",
              "mirroring"
            ]
          },
          "expectedShareId": {
            "type": "string",
            "format": "uuid",
            "nullable": true
          },
          "expectedAssistanceId": {
            "type": "string",
            "format": "uuid",
            "nullable": true
          }
        },
        "required": [
          "mode",
          "expectedMode",
          "expectedShareId",
          "expectedAssistanceId"
        ]
      },
      "DocumentOpenPayload": {
        "type": "object",
        "properties": {
          "materialId": {
            "type": "string",
            "format": "uuid"
          },
          "page": {
            "type": "integer",
            "minimum": 1
          }
        },
        "required": [
          "materialId",
          "page"
        ]
      },
      "ShareStartPayload": {
        "type": "object",
        "properties": {
          "type": {
            "type": "string",
            "enum": [
              "screen",
              "media",
              "document"
            ]
          },
          "materialId": {
            "type": "string",
            "format": "uuid"
          }
        },
        "required": [
          "type"
        ]
      },
      "EmptyPayload": {
        "type": "object",
        "properties": {},
        "required": []
      },
      "MediaUpdatePayload": {
        "type": "object",
        "properties": {
          "playing": {
            "type": "boolean"
          },
          "position": {
            "type": "number",
            "format": "double",
            "minimum": 0
          }
        },
        "required": [
          "playing",
          "position"
        ]
      },
      "DocumentPagePayload": {
        "type": "object",
        "properties": {
          "page": {
            "type": "integer",
            "minimum": 1
          }
        },
        "required": [
          "page"
        ]
      },
      "StrokeAddPayload": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "format": "uuid"
          },
          "shareId": {
            "type": "string",
            "format": "uuid"
          },
          "page": {
            "type": "integer",
            "minimum": 1
          },
          "tool": {
            "type": "string",
            "enum": [
              "pen",
              "highlighter"
            ]
          },
          "color": {
            "type": "string",
            "pattern": "^#[0-9a-fA-F]{6}$"
          },
          "points": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/Point"
            },
            "minItems": 1,
            "maxItems": 20000
          }
        },
        "required": [
          "id",
          "shareId",
          "page",
          "tool",
          "color",
          "points"
        ]
      },
      "StrokeErasePayload": {
        "type": "object",
        "properties": {
          "ids": {
            "type": "array",
            "items": {
              "type": "string",
              "format": "uuid"
            },
            "maxItems": 500
          }
        },
        "required": [
          "ids"
        ]
      },
      "ParticipantControlPayload": {
        "type": "object",
        "description": "선생님이 학생 한 명의 마이크·카메라·판서 허용을 바꿉니다. 한 번에 하나 이상 지정합니다.",
        "properties": {
          "userId": {
            "type": "string",
            "format": "uuid"
          },
          "microphone": {
            "type": "boolean"
          },
          "camera": {
            "type": "boolean"
          },
          "annotation": {
            "type": "boolean"
          }
        },
        "required": [
          "userId"
        ]
      },
      "ParticipantMediaRequest": {
        "type": "object",
        "description": "선생님이 요청한 마이크·카메라 상태입니다. 대상 학생의 현재 수업 연결에만 보냅니다.",
        "properties": {
          "lessonId": {
            "type": "string",
            "format": "uuid"
          },
          "userId": {
            "type": "string",
            "format": "uuid"
          },
          "requestedBy": {
            "type": "string",
            "format": "uuid"
          },
          "microphone": {
            "type": "boolean"
          },
          "camera": {
            "type": "boolean"
          }
        },
        "required": [
          "lessonId",
          "userId",
          "requestedBy"
        ]
      },
      "AssistanceGeometry": {
        "type": "object",
        "x-feature": "meeting.remote-assistance",
        "properties": {
          "width": {
            "type": "integer",
            "minimum": 1,
            "maximum": 16384
          },
          "height": {
            "type": "integer",
            "minimum": 1,
            "maximum": 16384
          },
          "rotation": {
            "type": "integer",
            "enum": [
              0,
              90,
              180,
              270
            ]
          },
          "version": {
            "type": "integer",
            "minimum": 1
          }
        },
        "required": [
          "width",
          "height",
          "rotation",
          "version"
        ]
      },
      "AssistanceSession": {
        "type": "object",
        "x-feature": "meeting.remote-assistance",
        "properties": {
          "id": {
            "type": "string",
            "format": "uuid"
          },
          "teacherId": {
            "type": "string"
          },
          "studentId": {
            "type": "string"
          },
          "status": {
            "type": "string",
            "enum": [
              "pending",
              "approved",
              "active"
            ]
          },
          "expiresAt": {
            "type": "string",
            "format": "date-time",
            "nullable": true
          },
          "shareId": {
            "type": "string"
          },
          "geometry": {
            "$ref": "#/components/schemas/AssistanceGeometry"
          },
          "annotation": {
            "type": "boolean",
            "description": "meeting.remote-annotation: 승인한 학생 앱이 선생님 판서를 학생 기기 화면 위에 표시할 수 있으면 true입니다. 서버가 학생 연결의 플랫폼·계약 revision으로 정하며 현재 Android 앱만 true입니다. false이거나 값이 없으면 선생님은 이 공유에 판서할 수 없고 포인터만 사용합니다."
          },
          "control": {
            "type": "string",
            "enum": [
              "unavailable",
              "off",
              "pending",
              "active"
            ],
            "description": "meeting.remote-control: 선생님의 학생 기기 원격 조작 상태입니다. 서버가 학생 연결의 플랫폼·계약 revision으로 정하며 Android 앱만 unavailable이 아닙니다. off(꺼짐) → pending(선생님 요청, 학생 허용 대기) → active(학생이 허용해 선생님 입력 전달). 이전 서버는 이 필드를 보내지 않습니다."
          }
        },
        "required": [
          "id",
          "teacherId",
          "studentId",
          "status",
          "expiresAt"
        ]
      },
      "AssistancePointer": {
        "type": "object",
        "x-feature": "meeting.remote-assistance",
        "properties": {
          "lessonId": {
            "type": "string",
            "format": "uuid"
          },
          "sessionId": {
            "type": "string",
            "format": "uuid"
          },
          "shareId": {
            "type": "string",
            "format": "uuid"
          },
          "geometryVersion": {
            "type": "integer",
            "minimum": 1
          },
          "x": {
            "type": "number",
            "minimum": 0,
            "maximum": 1
          },
          "y": {
            "type": "number",
            "minimum": 0,
            "maximum": 1
          },
          "authorId": {
            "type": "string"
          }
        },
        "required": [
          "lessonId",
          "sessionId",
          "shareId",
          "geometryVersion",
          "x",
          "y"
        ]
      },
      "AssistanceInput": {
        "type": "object",
        "x-feature": "meeting.remote-control",
        "description": "선생님의 원격 조작 입력입니다. down·move·up·cancel은 공유 화면의 정규화 좌표(0~1)로 한 손가락 동작을 만들고, back·home·recents는 시스템 버튼입니다. 누른 채 멈춰 있어도 move를 250ms마다 다시 보내며, 학생 앱은 1초 동안 입력이 없으면 동작을 취소합니다.",
        "properties": {
          "lessonId": {
            "type": "string",
            "format": "uuid"
          },
          "sessionId": {
            "type": "string",
            "format": "uuid"
          },
          "shareId": {
            "type": "string",
            "format": "uuid"
          },
          "geometryVersion": {
            "type": "integer",
            "minimum": 1
          },
          "action": {
            "type": "string",
            "enum": [
              "down",
              "move",
              "up",
              "cancel",
              "back",
              "home",
              "recents"
            ]
          },
          "x": {
            "type": "number",
            "minimum": 0,
            "maximum": 1
          },
          "y": {
            "type": "number",
            "minimum": 0,
            "maximum": 1
          },
          "time": {
            "type": "integer",
            "minimum": 0,
            "description": "down 이후 경과 시간(ms). 학생 앱이 동작 속도를 재현하는 데 씁니다."
          },
          "authorId": {
            "type": "string"
          }
        },
        "required": [
          "lessonId",
          "sessionId",
          "shareId",
          "geometryVersion",
          "action"
        ]
      },
      "AssistanceRequestPayload": {
        "type": "object",
        "x-feature": "meeting.remote-assistance",
        "properties": {
          "studentId": {
            "type": "string",
            "format": "uuid"
          }
        },
        "required": [
          "studentId"
        ]
      },
      "AssistanceRespondPayload": {
        "type": "object",
        "x-feature": "meeting.remote-assistance",
        "properties": {
          "sessionId": {
            "type": "string",
            "format": "uuid"
          },
          "approved": {
            "type": "boolean"
          }
        },
        "required": [
          "sessionId",
          "approved"
        ]
      },
      "AssistanceStartPayload": {
        "type": "object",
        "x-feature": "meeting.remote-assistance",
        "properties": {
          "sessionId": {
            "type": "string",
            "format": "uuid"
          },
          "geometry": {
            "$ref": "#/components/schemas/AssistanceGeometry"
          }
        },
        "required": [
          "sessionId",
          "geometry"
        ]
      },
      "AssistanceGeometryPayload": {
        "type": "object",
        "x-feature": "meeting.remote-assistance",
        "properties": {
          "sessionId": {
            "type": "string",
            "format": "uuid"
          },
          "geometry": {
            "$ref": "#/components/schemas/AssistanceGeometry"
          }
        },
        "required": [
          "sessionId",
          "geometry"
        ]
      },
      "AssistanceStopPayload": {
        "type": "object",
        "x-feature": "meeting.remote-assistance",
        "properties": {
          "sessionId": {
            "type": "string",
            "format": "uuid"
          }
        },
        "required": [
          "sessionId"
        ]
      },
      "AssistanceControlPayload": {
        "type": "object",
        "x-feature": "meeting.remote-control",
        "properties": {
          "sessionId": {
            "type": "string",
            "format": "uuid"
          }
        },
        "required": [
          "sessionId"
        ]
      },
      "AssistanceControlRespondPayload": {
        "type": "object",
        "x-feature": "meeting.remote-control",
        "properties": {
          "sessionId": {
            "type": "string",
            "format": "uuid"
          },
          "approved": {
            "type": "boolean"
          }
        },
        "required": [
          "sessionId",
          "approved"
        ]
      },
      "ClassNoteLesson": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "format": "uuid"
          },
          "title": {
            "type": "string"
          },
          "startsAt": {
            "type": "string",
            "format": "date-time"
          },
          "teacherName": {
            "type": "string"
          },
          "subject": {
            "$ref": "#/components/schemas/TeacherSubject",
            "description": "Subject the note image is stored under (classroom.subject-storage). Omitted when unclassified."
          }
        },
        "required": [
          "id",
          "title",
          "startsAt",
          "teacherName"
        ]
      },
      "ClassNoteTarget": {
        "type": "object",
        "properties": {
          "lesson": {
            "allOf": [
              {
                "$ref": "#/components/schemas/ClassNoteLesson"
              }
            ],
            "nullable": true
          }
        },
        "required": [
          "lesson"
        ]
      },
      "ClassNoteImage": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "format": "uuid"
          },
          "createdAt": {
            "type": "string",
            "format": "date-time"
          }
        },
        "required": [
          "id",
          "createdAt"
        ]
      },
      "ClassNoteWorksheet": {
        "type": "object",
        "properties": {
          "lesson": {
            "$ref": "#/components/schemas/ClassNoteLesson"
          },
          "studentName": {
            "type": "string"
          },
          "original": {
            "$ref": "#/components/schemas/ClassNoteImage"
          },
          "correction": {
            "allOf": [
              {
                "$ref": "#/components/schemas/ClassNoteImage"
              }
            ],
            "nullable": true
          }
        },
        "required": [
          "lesson",
          "studentName",
          "original",
          "correction"
        ]
      },
      "ClassNoteCapture": {
        "type": "object",
        "properties": {
          "lesson": {
            "$ref": "#/components/schemas/ClassNoteLesson"
          },
          "image": {
            "$ref": "#/components/schemas/ClassNoteImage"
          },
          "source": {
            "type": "string",
            "enum": [
              "self",
              "teacher"
            ]
          }
        },
        "required": [
          "lesson",
          "image",
          "source"
        ]
      },
      "StudentAttendanceStatus": {
        "type": "string",
        "x-feature": "classroom.attendance",
        "enum": [
          "PRESENT",
          "LATE",
          "ABSENT"
        ]
      },
      "StudentAttendanceReason": {
        "type": "string",
        "x-feature": "classroom.attendance",
        "enum": [
          "DEVICE",
          "NETWORK",
          "OTHER"
        ]
      },
      "StudentAttendanceStudent": {
        "type": "object",
        "x-feature": "classroom.attendance",
        "properties": {
          "id": {
            "type": "string",
            "format": "uuid"
          },
          "name": {
            "type": "string"
          }
        },
        "required": [
          "id",
          "name"
        ]
      },
      "StudentAttendanceSummary": {
        "type": "object",
        "x-feature": "classroom.attendance",
        "properties": {
          "rate": {
            "type": "integer",
            "minimum": 0,
            "maximum": 100,
            "nullable": true
          },
          "present": {
            "type": "integer",
            "minimum": 0
          },
          "late": {
            "type": "integer",
            "minimum": 0
          },
          "absent": {
            "type": "integer",
            "minimum": 0
          }
        },
        "required": [
          "rate",
          "present",
          "late",
          "absent"
        ]
      },
      "StudentAttendanceRow": {
        "type": "object",
        "x-feature": "classroom.attendance",
        "properties": {
          "lessonId": {
            "type": "string",
            "format": "uuid"
          },
          "lessonTitle": {
            "type": "string"
          },
          "startsAt": {
            "type": "string",
            "format": "date-time"
          },
          "firstJoinedAt": {
            "type": "string",
            "format": "date-time",
            "nullable": true
          },
          "lastLeftAt": {
            "type": "string",
            "format": "date-time",
            "nullable": true
          },
          "durationSeconds": {
            "type": "integer",
            "minimum": 0
          },
          "status": {
            "$ref": "#/components/schemas/StudentAttendanceStatus"
          },
          "reason": {
            "allOf": [
              {
                "$ref": "#/components/schemas/StudentAttendanceReason"
              }
            ],
            "nullable": true
          },
          "memo": {
            "type": "string",
            "nullable": true,
            "maxLength": 500
          }
        },
        "required": [
          "lessonId",
          "lessonTitle",
          "startsAt",
          "firstJoinedAt",
          "lastLeftAt",
          "durationSeconds",
          "status",
          "reason",
          "memo"
        ]
      },
      "StudentAttendanceMonth": {
        "type": "object",
        "x-feature": "classroom.attendance",
        "properties": {
          "student": {
            "$ref": "#/components/schemas/StudentAttendanceStudent"
          },
          "month": {
            "type": "string",
            "pattern": "^[2-9]\\d{3}-(0[1-9]|1[0-2])$"
          },
          "summary": {
            "$ref": "#/components/schemas/StudentAttendanceSummary"
          },
          "rows": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/StudentAttendanceRow"
            }
          }
        },
        "required": [
          "student",
          "month",
          "summary",
          "rows"
        ]
      },
      "StudentAttendanceInput": {
        "type": "object",
        "x-feature": "classroom.attendance",
        "properties": {
          "status": {
            "$ref": "#/components/schemas/StudentAttendanceStatus"
          },
          "reason": {
            "allOf": [
              {
                "$ref": "#/components/schemas/StudentAttendanceReason"
              }
            ],
            "nullable": true
          },
          "memo": {
            "type": "string",
            "nullable": true,
            "maxLength": 500
          }
        },
        "required": [
          "status"
        ]
      },
      "PrejoinStudent": {
        "type": "object",
        "required": [
          "id",
          "name"
        ],
        "properties": {
          "id": {
            "type": "string"
          },
          "name": {
            "type": "string"
          }
        }
      },
      "PrejoinStatus": {
        "type": "object",
        "required": [
          "status"
        ],
        "properties": {
          "status": {
            "type": "string",
            "enum": [
              "SCHEDULED",
              "LIVE",
              "ENDED",
              "CANCELLED"
            ]
          },
          "waitingStudents": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/PrejoinStudent"
            }
          }
        }
      },
      "LessonRecordingInput": {
        "type": "object",
        "description": "앱·웹이 녹화를 마친 MP4(H.264, AAC 또는 Opus) 파일 정보",
        "properties": {
          "requestId": {
            "type": "string",
            "format": "uuid"
          },
          "size": {
            "type": "integer",
            "format": "int64",
            "minimum": 1
          },
          "durationMs": {
            "type": "integer",
            "format": "int64",
            "minimum": 0
          },
          "width": {
            "type": "integer",
            "minimum": 1
          },
          "height": {
            "type": "integer",
            "minimum": 1
          },
          "startedAt": {
            "type": "string",
            "format": "date-time"
          }
        },
        "required": [
          "requestId",
          "size",
          "durationMs",
          "width",
          "height",
          "startedAt"
        ]
      },
      "LessonRecording": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "format": "uuid"
          },
          "lessonId": {
            "type": "string",
            "format": "uuid"
          },
          "lessonTitle": {
            "type": "string"
          },
          "status": {
            "type": "string",
            "enum": [
              "uploading",
              "ready"
            ]
          },
          "size": {
            "type": "integer",
            "format": "int64"
          },
          "uploadedBytes": {
            "type": "integer",
            "format": "int64"
          },
          "chunkSize": {
            "type": "integer"
          },
          "durationMs": {
            "type": "integer",
            "format": "int64"
          },
          "width": {
            "type": "integer"
          },
          "height": {
            "type": "integer"
          },
          "startedAt": {
            "type": "string",
            "format": "date-time"
          },
          "createdAt": {
            "type": "string",
            "format": "date-time"
          },
          "expiresAt": {
            "type": "string",
            "format": "date-time"
          },
          "lesson": {
            "$ref": "#/components/schemas/ClassNoteLesson",
            "description": "수업 기록 탭에서 수업 노트와 같은 날짜·과목·수업명 필터로 묶기 위한 수업 정보"
          }
        },
        "required": [
          "id",
          "lessonId",
          "lessonTitle",
          "status",
          "size",
          "uploadedBytes",
          "chunkSize",
          "durationMs",
          "width",
          "height",
          "startedAt",
          "createdAt",
          "expiresAt"
        ]
      },
      "LessonRepeatFrequency": {
        "type": "string",
        "x-feature": "classroom.repeat-schedule",
        "description": "WEEKLY: 매주, BIWEEKLY: 첫 수업 주부터 2주 간격",
        "enum": [
          "WEEKLY",
          "BIWEEKLY"
        ]
      },
      "LessonRepeat": {
        "type": "object",
        "x-feature": "classroom.repeat-schedule",
        "description": "반복 규칙. 날짜와 요일은 Asia/Seoul 기준입니다.",
        "properties": {
          "frequency": {
            "$ref": "#/components/schemas/LessonRepeatFrequency"
          },
          "weekdays": {
            "type": "array",
            "description": "ISO 요일(1=월요일 … 7=일요일)",
            "items": {
              "type": "integer",
              "minimum": 1,
              "maximum": 7
            },
            "minItems": 1,
            "maxItems": 7
          },
          "until": {
            "type": "string",
            "pattern": "^\\d{4}-\\d{2}-\\d{2}$",
            "description": "마지막 수업 날짜(YYYY-MM-DD, 포함)"
          }
        },
        "required": [
          "frequency",
          "weekdays",
          "until"
        ]
      },
      "LessonSeriesInput": {
        "type": "object",
        "x-feature": "classroom.repeat-schedule",
        "description": "lesson.startsAt·endsAt은 첫 날짜와 수업 시각입니다. 첫 날짜부터 until까지 선택한 요일마다 같은 시각의 수업을 만듭니다.",
        "properties": {
          "lesson": {
            "$ref": "#/components/schemas/LessonInput"
          },
          "repeat": {
            "$ref": "#/components/schemas/LessonRepeat"
          }
        },
        "required": [
          "lesson",
          "repeat"
        ]
      },
      "LessonSeries": {
        "type": "object",
        "x-feature": "classroom.repeat-schedule",
        "properties": {
          "lessons": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/Lesson"
            }
          }
        },
        "required": [
          "lessons"
        ]
      },
      "LessonSubjectSwitchInput": {
        "type": "object",
        "x-feature": "classroom.subject-switch",
        "properties": {
          "subjectId": {
            "type": "string",
            "format": "uuid"
          }
        },
        "required": [
          "subjectId"
        ]
      },
      "PrivateLesson": {
        "type": "object",
        "x-feature": "meeting.private-lesson",
        "description": "meeting.private-lesson: 선생님이 학생 한 명과만 수업하는 중이면 포함합니다. 값이 없으면 모두 함께 수업합니다. studentId는 선생님과 지정 학생에게만 보내고, 대기 학생에게는 생략합니다. 대기 학생의 스냅숏에서는 공유·판서·학생 화면 보기와 1:1 채팅도 빠집니다.",
        "properties": {
          "studentId": {
            "type": "string",
            "format": "uuid"
          },
          "startedAt": {
            "type": "string",
            "format": "date-time"
          }
        },
        "required": [
          "startedAt"
        ]
      },
      "PrivateLessonSetPayload": {
        "type": "object",
        "x-feature": "meeting.private-lesson",
        "description": "수업 선생님이 1:1 수업을 시작·변경(studentId)하거나 끝냅니다(null). expected 값이 현재 상태와 다르면 LESSON_MODE_CHANGED입니다. 시작·변경·종료하면 진행 중인 공유와 학생 화면 보기 요청을 끝냅니다.",
        "properties": {
          "studentId": {
            "type": "string",
            "format": "uuid",
            "nullable": true
          },
          "expectedStudentId": {
            "type": "string",
            "format": "uuid",
            "nullable": true
          },
          "expectedShareId": {
            "type": "string",
            "format": "uuid",
            "nullable": true
          },
          "expectedAssistanceId": {
            "type": "string",
            "format": "uuid",
            "nullable": true
          }
        },
        "required": [
          "studentId",
          "expectedStudentId",
          "expectedShareId",
          "expectedAssistanceId"
        ]
      },
      "ObservationLesson": {
        "type": "object",
        "x-feature": "meeting.observer",
        "properties": {
          "lesson": {
            "$ref": "#/components/schemas/Lesson"
          },
          "children": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/User"
            },
            "default": [],
            "description": "학부모 계정이면 이 수업에 참여하는 자녀. 관리자는 빈 배열입니다."
          }
        },
        "required": [
          "lesson",
          "children"
        ]
      },
      "ObserveResult": {
        "type": "object",
        "x-feature": "meeting.observer",
        "properties": {
          "lesson": {
            "$ref": "#/components/schemas/Lesson"
          },
          "token": {
            "type": "string",
            "description": "송출 권한 없이 숨김 참여자로 들어가는 LiveKit 입장 토큰"
          },
          "livekitUrl": {
            "type": "string"
          }
        },
        "required": [
          "lesson",
          "token",
          "livekitUrl"
        ]
      },
      "LessonScheduleRepeat": {
        "type": "object",
        "x-feature": "classroom.schedule",
        "description": "매주 반복 규칙. 날짜와 요일은 Asia/Seoul 기준입니다.",
        "properties": {
          "weekdays": {
            "type": "array",
            "description": "ISO 요일(1=월요일 … 7=일요일)",
            "items": {
              "type": "integer",
              "minimum": 1,
              "maximum": 7
            },
            "minItems": 1,
            "maxItems": 7
          },
          "until": {
            "type": "string",
            "pattern": "^\\d{4}-\\d{2}-\\d{2}$",
            "description": "마지막 수업 날짜(YYYY-MM-DD, 포함)"
          }
        },
        "required": [
          "weekdays",
          "until"
        ]
      },
      "LessonScheduleInput": {
        "type": "object",
        "x-feature": "classroom.schedule",
        "description": "회원 한 명의 1:1 화상 수업 일정. startsAt은 시작일과 수업 시작 시각입니다. 수업 길이는 서버가 40분으로 정합니다. repeat이 있으면 시작일부터 until까지 선택한 요일마다 같은 시각의 수업을 만듭니다.",
        "properties": {
          "studentId": {
            "type": "string",
            "format": "uuid"
          },
          "startsAt": {
            "type": "string",
            "format": "date-time"
          },
          "repeat": {
            "allOf": [
              {
                "$ref": "#/components/schemas/LessonScheduleRepeat"
              }
            ],
            "nullable": true
          },
          "skipConflicts": {
            "type": "boolean",
            "default": false,
            "description": "true이면 선생님의 다른 수업과 겹치는 회차를 빼고 만듭니다. false이면 한 회차라도 겹칠 때 아무 수업도 만들지 않습니다."
          }
        },
        "required": [
          "studentId",
          "startsAt"
        ]
      },
      "LessonSchedule": {
        "type": "object",
        "x-feature": "classroom.schedule",
        "properties": {
          "lessons": {
            "type": "array",
            "description": "만든 수업(시작 순)",
            "items": {
              "$ref": "#/components/schemas/Lesson"
            }
          },
          "skipped": {
            "type": "array",
            "description": "시간이 겹쳐 만들지 않은 회차의 시작 시각",
            "items": {
              "type": "string",
              "format": "date-time"
            }
          }
        },
        "required": [
          "lessons",
          "skipped"
        ]
      },
      "LessonRescheduleScope": {
        "type": "string",
        "x-feature": "classroom.schedule",
        "enum": [
          "ONE",
          "FOLLOWING"
        ],
        "description": "ONE은 이 수업만, FOLLOWING은 같은 반복 일정에서 이 수업과 이후 예정 수업을 모두 바꿉니다."
      },
      "LessonRescheduleInput": {
        "type": "object",
        "x-feature": "classroom.schedule",
        "description": "예정 수업의 시작 시각 변경. 수업 길이는 그대로입니다. FOLLOWING은 날짜가 같은 시각 변경에만 쓸 수 있습니다.",
        "properties": {
          "startsAt": {
            "type": "string",
            "format": "date-time"
          },
          "scope": {
            "allOf": [
              {
                "$ref": "#/components/schemas/LessonRescheduleScope"
              }
            ],
            "default": "ONE"
          }
        },
        "required": [
          "startsAt"
        ]
      },
      "LessonReschedule": {
        "type": "object",
        "x-feature": "classroom.schedule",
        "properties": {
          "lessons": {
            "type": "array",
            "description": "시각이 바뀐 수업(시작 순)",
            "items": {
              "$ref": "#/components/schemas/Lesson"
            }
          }
        },
        "required": [
          "lessons"
        ]
      },
      "HomeworkTarget": {
        "type": "object",
        "description": "Where a student's homework goes now: the most recently completed lesson by default (falling back to live/scheduled), selectable lessons, and the learned subjects.",
        "properties": {
          "teacherName": {
            "type": "string",
            "nullable": true
          },
          "subjects": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/TeacherSubject"
            }
          },
          "lesson": {
            "$ref": "#/components/schemas/ClassNoteLesson",
            "description": "Default lesson (most recently completed lesson first); omitted when no lesson exists."
          },
          "lessons": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/ClassNoteLesson"
            },
            "description": "Selectable lessons for homework submission, default lesson first."
          }
        },
        "required": [
          "teacherName",
          "subjects"
        ]
      },
      "HomeworkPage": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "format": "uuid",
            "description": "The submitted photo's id; markings are saved against it."
          },
          "original": {
            "$ref": "#/components/schemas/ClassNoteImage"
          },
          "correction": {
            "allOf": [
              {
                "$ref": "#/components/schemas/ClassNoteImage"
              }
            ],
            "nullable": true,
            "description": "The marked page. Students never receive a draft."
          },
          "draft": {
            "type": "boolean",
            "description": "True while the teacher's marking is saved as a draft (teachers only)."
          }
        },
        "required": [
          "id",
          "original",
          "correction",
          "draft"
        ]
      },
      "Homework": {
        "type": "object",
        "description": "Photos a student submitted together, with the teacher's marking per page.",
        "properties": {
          "id": {
            "type": "string",
            "format": "uuid"
          },
          "studentId": {
            "type": "string",
            "format": "uuid"
          },
          "studentName": {
            "type": "string"
          },
          "teacherName": {
            "type": "string"
          },
          "subject": {
            "allOf": [
              {
                "$ref": "#/components/schemas/TeacherSubject"
              }
            ],
            "description": "Omitted when the student submitted without a subject."
          },
          "submittedAt": {
            "type": "string",
            "format": "date-time"
          },
          "status": {
            "type": "string",
            "enum": [
              "submitted",
              "marked"
            ],
            "description": "marked once any page has a saved (not draft) marking."
          },
          "pages": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/HomeworkPage"
            }
          }
        },
        "required": [
          "id",
          "studentId",
          "studentName",
          "teacherName",
          "submittedAt",
          "status",
          "pages"
        ]
      },
      "HomeworkStudent": {
        "type": "object",
        "properties": {
          "student": {
            "$ref": "#/components/schemas/User"
          },
          "pending": {
            "type": "integer",
            "description": "Submitted homework waiting for marking."
          },
          "marked": {
            "type": "integer"
          }
        },
        "required": [
          "student",
          "pending",
          "marked"
        ]
      },
      "HomeworkStroke": {
        "type": "object",
        "description": "One pen stroke on a page; points are x,y pairs from 0 to 1 of the page width and height.",
        "properties": {
          "color": {
            "type": "string"
          },
          "width": {
            "type": "number",
            "format": "double",
            "description": "Fraction of the page width."
          },
          "points": {
            "type": "array",
            "items": {
              "type": "number",
              "format": "double"
            }
          }
        },
        "required": [
          "color",
          "width",
          "points"
        ]
      },
      "HomeworkMarking": {
        "type": "object",
        "properties": {
          "draft": {
            "type": "boolean"
          },
          "strokes": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/HomeworkStroke"
            }
          }
        },
        "required": [
          "draft",
          "strokes"
        ]
      },
      "HomeworkSubjectInput": {
        "type": "object",
        "properties": {
          "subjectId": {
            "type": "string",
            "format": "uuid"
          }
        },
        "required": [
          "subjectId"
        ]
      },
      "TrialLessonInput": {
        "type": "object",
        "properties": {
          "guestName": {
            "type": "string",
            "minLength": 1,
            "maxLength": 60
          },
          "startsAt": {
            "type": "string",
            "format": "date-time"
          },
          "endsAt": {
            "type": "string",
            "format": "date-time",
            "nullable": true
          },
          "subjectId": {
            "type": "string",
            "format": "uuid",
            "nullable": true
          }
        },
        "required": [
          "guestName",
          "startsAt"
        ]
      },
      "TrialLessonLink": {
        "type": "object",
        "properties": {
          "lesson": {
            "$ref": "#/components/schemas/Lesson"
          },
          "sharePath": {
            "type": "string"
          },
          "expiresAt": {
            "type": "string",
            "format": "date-time"
          }
        },
        "required": [
          "lesson",
          "sharePath",
          "expiresAt"
        ]
      },
      "TrialLessonInfo": {
        "type": "object",
        "properties": {
          "lessonId": {
            "type": "string",
            "format": "uuid"
          },
          "status": {
            "type": "string",
            "enum": [
              "SCHEDULED",
              "LIVE",
              "ENDED",
              "CANCELLED"
            ]
          },
          "title": {
            "type": "string"
          },
          "guestName": {
            "type": "string"
          },
          "teacherName": {
            "type": "string"
          },
          "startsAt": {
            "type": "string",
            "format": "date-time"
          },
          "endsAt": {
            "type": "string",
            "format": "date-time",
            "nullable": true
          },
          "subject": {
            "$ref": "#/components/schemas/TeacherSubject"
          }
        },
        "required": [
          "lessonId",
          "status",
          "title",
          "guestName",
          "teacherName",
          "startsAt",
          "endsAt"
        ]
      },
      "TrialEnterResult": {
        "type": "object",
        "properties": {
          "user": {
            "$ref": "#/components/schemas/User"
          },
          "lesson": {
            "$ref": "#/components/schemas/Lesson"
          }
        },
        "required": [
          "user",
          "lesson"
        ]
      },
      "ApkUnlockInput": {
        "type": "object",
        "properties": {
          "password": {
            "type": "string"
          }
        },
        "required": [
          "password"
        ]
      },
      "ApkOkResponse": {
        "type": "object",
        "properties": {
          "ok": {
            "type": "boolean"
          }
        },
        "required": [
          "ok"
        ]
      },
      "ApkFile": {
        "type": "object",
        "properties": {
          "name": {
            "type": "string"
          },
          "key": {
            "type": "string"
          },
          "size": {
            "type": "integer",
            "format": "int64"
          },
          "updatedAt": {
            "type": "string",
            "format": "date-time"
          }
        },
        "required": [
          "name",
          "key",
          "size",
          "updatedAt"
        ]
      },
      "ApkListResponse": {
        "type": "object",
        "properties": {
          "folder": {
            "type": "string"
          },
          "files": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/ApkFile"
            }
          }
        },
        "required": [
          "folder",
          "files"
        ]
      },
      "NotificationKind": {
        "type": "string",
        "enum": [
          "beforeLesson",
          "lessonStart",
          "studentAbsent",
          "homeworkSubmitted"
        ]
      },
      "NotificationSettings": {
        "type": "object",
        "required": [
          "beforeLesson",
          "lessonStart",
          "studentAbsent",
          "homeworkSubmitted"
        ],
        "properties": {
          "beforeLesson": {
            "type": "boolean"
          },
          "lessonStart": {
            "type": "boolean"
          },
          "studentAbsent": {
            "type": "boolean"
          },
          "homeworkSubmitted": {
            "type": "boolean"
          }
        }
      },
      "NotificationUpdate": {
        "type": "object",
        "required": [
          "kind",
          "enabled"
        ],
        "properties": {
          "kind": {
            "$ref": "#/components/schemas/NotificationKind"
          },
          "enabled": {
            "type": "boolean"
          }
        }
      },
      "TeacherNotice": {
        "type": "object",
        "required": [
          "id",
          "kind",
          "detail"
        ],
        "properties": {
          "id": {
            "type": "string"
          },
          "kind": {
            "$ref": "#/components/schemas/NotificationKind"
          },
          "detail": {
            "type": "string"
          }
        }
      },
      "TeacherNotifications": {
        "type": "object",
        "required": [
          "settings",
          "notices"
        ],
        "properties": {
          "settings": {
            "$ref": "#/components/schemas/NotificationSettings"
          },
          "notices": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/TeacherNotice"
            }
          }
        }
      },
      "AnnotationEmoticon": {
        "type": "object",
        "x-feature": "classroom.emoticons",
        "properties": {
          "lessonId": {
            "type": "string",
            "format": "uuid"
          },
          "shareId": {
            "type": "string",
            "format": "uuid"
          },
          "kind": {
            "type": "string",
            "enum": [
              "star",
              "score",
              "clap",
              "medal"
            ]
          }
        },
        "required": [
          "lessonId",
          "shareId",
          "kind"
        ]
      },
      "EmoticonAck": {
        "type": "object",
        "properties": {
          "ok": {
            "type": "boolean"
          },
          "error": {
            "$ref": "#/components/schemas/RealtimeError"
          }
        },
        "required": [
          "ok"
        ]
      }
    }
  }
} as const;
