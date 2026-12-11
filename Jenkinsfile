// BengkelGo CI/CD Pipeline — Express API + React Web + PostgreSQL/PostGIS + Redis
// Dipicu otomatis melalui GitHub Webhook pada branch bengkelgo
pipeline {
    agent any

    environment {
        API_IMAGE = 'aldirachmatdianto/bengkelgo-api'
        WEB_IMAGE = 'aldirachmatdianto/bengkelgo-web'
        REGISTRY_CREDENTIALS = 'dockerhub-credentials'
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Validate Stack & Database') {
            steps {
                bat '''
                    echo "=== Memvalidasi BengkelGo Stack (Express API + React Web + PostgreSQL/PostGIS + Redis) ==="
                    docker --version
                    copy /Y .env.example .env > nul
                    docker compose config --quiet
                    del /F /Q .env > nul
                    echo "Migrasi database PostgreSQL tersedia:"
                    dir /B backend\\src\\db\\migrations
                '''
            }
        }

        stage('Build Docker Images') {
            steps {
                bat "docker build -t %API_IMAGE%:%BUILD_NUMBER% -t %API_IMAGE%:latest ./backend"
                bat "docker build -t %WEB_IMAGE%:%BUILD_NUMBER% -t %WEB_IMAGE%:latest ./frontend"
            }
        }

        stage('Push Docker Images') {
            steps {
                withCredentials([usernamePassword(
                    credentialsId: REGISTRY_CREDENTIALS,
                    usernameVariable: 'DOCKER_USER',
                    passwordVariable: 'DOCKER_PASS'
                )]) {
                    bat '@echo %DOCKER_PASS%| docker login -u %DOCKER_USER% --password-stdin'
                    bat "docker push %API_IMAGE%:%BUILD_NUMBER%"
                    bat "docker push %API_IMAGE%:latest"
                    bat "docker push %WEB_IMAGE%:%BUILD_NUMBER%"
                    bat "docker push %WEB_IMAGE%:latest"
                    bat 'docker logout'
                }
            }
        }
    }

    post {
        success {
            echo "Build #${env.BUILD_NUMBER} selesai: image ${API_IMAGE} dan ${WEB_IMAGE} berhasil di-push ke Docker Hub."
        }
        failure {
            echo "Build #${env.BUILD_NUMBER} gagal. Silakan periksa Console Output pada stage yang gagal."
        }
        always {
            echo 'Pipeline BengkelGo selesai dieksekusi.'
        }
    }
}
