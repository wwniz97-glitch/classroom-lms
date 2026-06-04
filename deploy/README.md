# Deployment

This project can run on a small VPS with Docker. The app listens on port `8127`
inside the container and stores prototype data in `/app/school-app/data`.

## Build and Run

```bash
docker build -t classroom-lms .
docker run -d \
  --name classroom-lms \
  --restart unless-stopped \
  -p 8127:8127 \
  -e CLASSROOM_SMS_MODE=demo \
  -e CLASSROOM_TEACHER_PASSWORD='change-me-teacher' \
  -e CLASSROOM_STUDENT_PASSWORD='change-me-student' \
  -v classroom-lms-data:/app/school-app/data \
  classroom-lms
```

Open:

```text
http://SERVER_IP:8127/school-app/
```

## Mobile Apps

After the server URL is ready, sync mobile builds with that URL:

```bash
MOBILE_API_BASE=https://YOUR_DOMAIN npm run mobile:sync:ios
MOBILE_API_BASE=https://YOUR_DOMAIN npm run mobile:sync:android
```

Then rebuild from Xcode / Android Studio.

## Production Notes

For real users, put Nginx or Caddy in front of this container and enable HTTPS.
Video calls, camera, microphone, and mobile app networking are much more reliable
with HTTPS than with plain HTTP.
