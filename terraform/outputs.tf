output "instance_id" {
  description = "EC2 instance ID (INSTANCE_ID for the deployment scripts and Jenkins)"
  value       = aws_instance.cloudlaunch.id
}

output "public_ip" {
  description = "Public IP address of the application server"
  value       = aws_instance.cloudlaunch.public_ip
}

output "application_url" {
  description = "Public URL of the application"
  value       = "http://${aws_instance.cloudlaunch.public_ip}"
}

output "backend_repository_url" {
  description = "ECR repository URL for the backend image"
  value       = aws_ecr_repository.backend.repository_url
}

output "frontend_repository_url" {
  description = "ECR repository URL for the frontend image"
  value       = aws_ecr_repository.frontend.repository_url
}
