pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
// Limit the alternate official Central endpoint to unit-test dependencies.
val junitCentral = when (providers.gradleProperty("bttJUnitCentral").orElse("primary").get()) {
    "primary" -> "https://repo.maven.apache.org/maven2"
    "alternate" -> "https://repo1.maven.org/maven2"
    else -> error("bttJUnitCentral must be primary or alternate")
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        exclusiveContent {
            forRepository {
                maven {
                    name = "BttJUnitCentral"
                    url = uri(junitCentral)
                }
            }
            filter {
                includeGroup("junit")
                includeGroup("org.hamcrest")
            }
        }
        google()
        mavenCentral()
        maven {
            url = uri("https://artifact.bytedance.com/repository/pangle")
        }
    }
}
rootProject.name = "Break-the-Thrones-Android"
include(":app")
