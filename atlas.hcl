env "local" {
  src = "file://db/schema.sql"
  dev = "docker://postgres/17/dev?search_path=public"

  migration {
    dir = "file://db/migrations"
  }

  format {
    migrate {
      diff = "{{ sql . \"  \" }}"
    }
  }
}

env "remote" {
  src     = "file://db/schema.sql"
  url     = getenv("DATABASE_URL")
  dev     = "docker://postgres/17/dev?search_path=public"
  schemas = ["public"]

  migration {
    dir = "file://db/migrations"
  }
}
