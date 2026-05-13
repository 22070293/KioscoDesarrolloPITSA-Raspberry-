#!/bin/sh
# Script to launch Chromium in kiosk mode on Raspberry Pi autologin
URL=${KIOSK_URL:-http://localhost:3000}
chromium --kiosk --noerrdialogs --disable-infobars --incognito "$URL"
