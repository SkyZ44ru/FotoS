@echo off
chcp 65001 >nul
REM Отмена регистрации FotoS как приложения для картинок (текущий пользователь)

reg delete "HKCU\Software\Classes\FotoS.Image" /f >nul 2>&1
reg delete "HKCU\Software\Classes\Applications\FotoS.exe" /f >nul 2>&1
for %%E in (png jpg jpeg webp gif bmp avif tif tiff heic heif ico svg) do (
  reg delete "HKCU\Software\Classes\.%%E" /ve /f >nul 2>&1
)

echo Регистрация FotoS для картинок удалена.
echo Если нужно вернуть другое приложение по умолчанию:
echo Параметры Windows - Приложения - Приложения по умолчанию.
pause
