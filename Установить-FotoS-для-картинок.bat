@echo off
chcp 65001 >nul
cd /d "%~dp0"
REM Регистрация FotoS как приложения для открытия картинок (текущий пользователь, без прав администратора)

reg add "HKCU\Software\Classes\FotoS.Image" /ve /t REG_SZ /d "Изображение FotoS" /f >nul
reg add "HKCU\Software\Classes\FotoS.Image\DefaultIcon" /ve /t REG_SZ /d "\"%~dp0FotoS.exe\",0" /f >nul
reg add "HKCU\Software\Classes\FotoS.Image\shell\open\command" /ve /t REG_SZ /d "\"%~dp0FotoS.exe\" \"%%1\"" /f >nul

reg add "HKCU\Software\Classes\Applications\FotoS.exe" /v "FriendlyAppName" /t REG_SZ /d "FotoS" /f >nul
reg add "HKCU\Software\Classes\Applications\FotoS.exe\shell\open\command" /ve /t REG_SZ /d "\"%~dp0FotoS.exe\" \"%%1\"" /f >nul

for %%E in (png jpg jpeg webp gif bmp avif tif tiff heic heif ico svg) do (
  reg add "HKCU\Software\Classes\.%%E" /ve /t REG_SZ /d "FotoS.Image" /f >nul
  reg add "HKCU\Software\Classes\Applications\FotoS.exe\SupportedTypes" /v ".%%E" /t REG_SZ /d "" /f >nul
)

echo Готово: теперь картинки можно открывать двойным кликом в FotoS
echo или правой кнопкой мыши - Открыть с помощью - FotoS.
pause
